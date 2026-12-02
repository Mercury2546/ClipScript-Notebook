"""FastAPI backend for ClipScript Notebook."""

from __future__ import annotations

import os
import tempfile
from pathlib import Path
from typing import Optional

from dotenv import load_dotenv
from fastapi import FastAPI, File, Form, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel

import db
from ai_engine import (
    AVAILABLE_GEMINI_MODELS,
    DEFAULT_GEMINI_MODEL,
    OLLAMA_BASE_URL,
    list_ollama_models,
    run_prompt_on_sources,
    transcribe_audio_with_gemini_chunks,
)
from frames import FRAMES_DIR, attach_frames_to_markdown
from media_extractor import (
    download_youtube_audio,
    extract_audio_from_video,
    extract_pdf_text,
    extract_youtube_id,
    fetch_youtube_transcript,
    get_youtube_title,
    transcribe_audio_offline,
)
from podcast import AUDIO_OUT_DIR, generate_podcast_audio
from skills import (
    AGENT_SKILLS,
    build_mindmap_prompt,
    build_podcast_script_prompt,
    build_summary_prompt,
)

load_dotenv(Path(__file__).resolve().parent / ".env")
db.init_db()

app = FastAPI(title="ClipScript Notebook API", version="1.0.0")
_cors_raw = os.getenv("CORS_ORIGINS", "http://localhost:3000,http://127.0.0.1:3000")
_cors_origins = [o.strip() for o in _cors_raw.split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.mount("/audio", StaticFiles(directory=str(AUDIO_OUT_DIR)), name="audio")
app.mount("/frames", StaticFiles(directory=str(FRAMES_DIR)), name="frames")

VIDEO_EXTS = {".mp4", ".mov", ".mkv", ".webm", ".avi"}
AUDIO_EXTS = {".mp3", ".m4a", ".wav", ".ogg", ".aac"}


class NotebookCreate(BaseModel):
    title: str = "Notebook ใหม่"


class NotebookRename(BaseModel):
    title: str


class YouTubeSourceIn(BaseModel):
    url: str
    whisper_size: str = "small"
    whisper_lang: str = "th"


class TextSourceIn(BaseModel):
    title: str = "ข้อความที่วาง"
    content: str


class SourceToggle(BaseModel):
    active: bool


class StudioRequest(BaseModel):
    kind: str = "summary"  # summary | mindmap | podcast
    skill: str = "Study & Summary Agent"
    custom_skill: str = ""
    language: str = "ภาษาไทย"
    detail_level: str = "สรุปละเอียด"
    provider: str = "gemini"
    api_key: str = ""
    gemini_model: str = DEFAULT_GEMINI_MODEL
    ollama_url: str = OLLAMA_BASE_URL
    ollama_model: str = "qwen2.5:3b"


class ChatRequest(BaseModel):
    question: str
    skill: str = "Study & Summary Agent"
    custom_skill: str = ""
    provider: str = "gemini"
    api_key: str = ""
    gemini_model: str = DEFAULT_GEMINI_MODEL
    ollama_url: str = OLLAMA_BASE_URL
    ollama_model: str = "qwen2.5:3b"


@app.get("/api/health")
def health():
    return {
        "ok": True,
        "has_env_key": bool(os.getenv("GEMINI_API_KEY", "").strip()),
        "gemini_models": AVAILABLE_GEMINI_MODELS,
        "ollama_models": list_ollama_models(),
        "skills": [
            {"name": k, **v} for k, v in AGENT_SKILLS.items()
        ]
        + [{"name": "Custom Skill", "icon": "wrench", "description": "กำหนดคำสั่ง AI Agent เอง", "instruction": ""}],
    }


@app.get("/api/notebooks")
def get_notebooks():
    nbs = db.list_notebooks()
    if not nbs:
        nbs = [db.create_notebook("My First Notebook")]
    return nbs


@app.post("/api/notebooks")
def create_notebook(payload: NotebookCreate):
    return db.create_notebook(payload.title)


@app.patch("/api/notebooks/{nb_id}")
def rename_notebook(nb_id: str, payload: NotebookRename):
    db.rename_notebook(nb_id, payload.title)
    return {"ok": True}


@app.delete("/api/notebooks/{nb_id}")
def remove_notebook(nb_id: str):
    db.delete_notebook(nb_id)
    return {"ok": True}


@app.get("/api/notebooks/{nb_id}")
def get_notebook(nb_id: str):
    nb = db.get_notebook_detail(nb_id)
    if not nb:
        raise HTTPException(status_code=404, detail="Notebook not found")
    return nb


@app.post("/api/notebooks/{nb_id}/sources/youtube")
def add_youtube_source(nb_id: str, payload: YouTubeSourceIn):
    video_id = extract_youtube_id(payload.url)
    if not video_id:
        raise HTTPException(status_code=400, detail="ลิงก์ YouTube ไม่ถูกต้อง")

    clean_url = f"https://www.youtube.com/watch?v={video_id}"
    is_cloud = bool(os.getenv("RENDER") or os.getenv("RAILWAY_ENVIRONMENT"))

    try:
        transcript = fetch_youtube_transcript(video_id)
        title = get_youtube_title(clean_url)
        method = "YT Transcript"

        if not transcript:
            with tempfile.TemporaryDirectory() as tmp:
                tmp_dir = Path(tmp)
                audio_path, fetched_title = download_youtube_audio(clean_url, tmp_dir)
                if fetched_title:
                    title = fetched_title
                if is_cloud:
                    transcript = transcribe_audio_with_gemini_chunks(audio_path)
                    method = "Gemini Audio"
                else:
                    transcript, device = transcribe_audio_offline(
                        audio_path, model_size=payload.whisper_size, language=payload.whisper_lang
                    )
                    method = f"Whisper ({payload.whisper_size}/{device})"

        if not transcript or not transcript.strip():
            raise RuntimeError("ไม่สามารถดึงข้อความหรือถอดเสียงจากคลิปนี้ได้")

        return db.add_source(nb_id, title=title, kind="YouTube", url=clean_url, method=method, content=transcript)
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@app.post("/api/notebooks/{nb_id}/sources/file")
async def add_file_source(
    nb_id: str,
    file: UploadFile = File(...),
    whisper_size: str = Form("small"),
    whisper_lang: str = Form("th"),
):
    name = file.filename or "uploaded_file"
    ext = Path(name).suffix.lower()
    raw = await file.read()
    is_cloud = bool(os.getenv("RENDER") or os.getenv("RAILWAY_ENVIRONMENT"))

    try:
        if ext in {".txt", ".md"}:
            content = raw.decode("utf-8", errors="replace")
            return db.add_source(nb_id, title=name, kind="Text", url="", method="Direct", content=content)

        if ext == ".pdf":
            content = extract_pdf_text(raw)
            if not content.strip():
                raise HTTPException(status_code=400, detail="ไม่พบข้อความในไฟล์ PDF นี้")
            return db.add_source(nb_id, title=name, kind="PDF", url="", method="PDF Text", content=content)

        if ext in VIDEO_EXTS or ext in AUDIO_EXTS:
            if is_cloud:
                raise HTTPException(
                    status_code=400,
                    detail="บนแพ็กเกจฟรี Render (512MB RAM) ไม่พอรัน Whisper สำหรับไฟล์วิดีโอ แนะนำให้รันบนเครื่องหรือใส่เป็นลิงก์ YouTube แทนครับ",
                )
            with tempfile.TemporaryDirectory() as tmp:
                tmp_dir = Path(tmp)
                raw_path = tmp_dir / name
                raw_path.write_bytes(raw)
                audio_path = extract_audio_from_video(raw_path, tmp_dir) if ext in VIDEO_EXTS else raw_path
                content, device = transcribe_audio_offline(
                    audio_path, model_size=whisper_size, language=whisper_lang
                )
            kind = "Video" if ext in VIDEO_EXTS else "Audio"
            return db.add_source(
                nb_id, title=name, kind=kind, url="", method=f"Whisper ({whisper_size}/{device})", content=content
            )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    raise HTTPException(status_code=400, detail=f"ยังไม่รองรับไฟล์นามสกุล {ext}")


@app.post("/api/notebooks/{nb_id}/sources/text")
def add_text_source(nb_id: str, payload: TextSourceIn):
    if not payload.content.strip():
        raise HTTPException(status_code=400, detail="ข้อความว่างเปล่า")
    return db.add_source(nb_id, title=payload.title, kind="Text", url="", method="Manual", content=payload.content.strip())


@app.patch("/api/sources/{source_id}")
def set_source_active(source_id: str, payload: SourceToggle):
    db.toggle_source(source_id, payload.active)
    return {"ok": True}


@app.delete("/api/sources/{source_id}")
def remove_source(source_id: str):
    db.delete_source(source_id)
    return {"ok": True}


def _active_sources_or_400(nb_id: str) -> list[dict]:
    nb = db.get_notebook_detail(nb_id)
    if not nb:
        raise HTTPException(status_code=404, detail="Notebook not found")
    active = [s for s in nb["sources"] if s["active"]]
    if not active:
        raise HTTPException(status_code=400, detail="กรุณาเพิ่มและเปิดใช้งานแหล่งข้อมูลอย่างน้อย 1 รายการ")
    return active


@app.post("/api/notebooks/{nb_id}/studio")
def generate_studio(nb_id: str, payload: StudioRequest):
    active = _active_sources_or_400(nb_id)
    skill_inst = (
        payload.custom_skill
        if payload.skill == "Custom Skill"
        else AGENT_SKILLS.get(payload.skill, {}).get("instruction", "")
    )

    try:
        if payload.kind == "summary":
            prompt = build_summary_prompt(payload.skill, payload.language, payload.detail_level, payload.custom_skill)
            content = run_prompt_on_sources(
                sources=active,
                prompt=prompt,
                chat_history=[],
                provider=payload.provider,
                api_key=payload.api_key,
                gemini_model=payload.gemini_model,
                ollama_url=payload.ollama_url,
                ollama_model=payload.ollama_model,
                extra_instruction=skill_inst,
            )
            if payload.detail_level == "สรุปละเอียด":
                video_src = next((s for s in active if s.get("url")), None)
                if video_src:
                    content = attach_frames_to_markdown(content, video_src["url"], max_frames=6)
            return db.save_studio_output(nb_id, kind="summary", skill=payload.skill, content=content)

        if payload.kind == "mindmap":
            prompt = build_mindmap_prompt(payload.language)
            content = run_prompt_on_sources(
                sources=active,
                prompt=prompt,
                chat_history=[],
                provider=payload.provider,
                api_key=payload.api_key,
                gemini_model=payload.gemini_model,
                ollama_url=payload.ollama_url,
                ollama_model=payload.ollama_model,
            )
            return db.save_studio_output(nb_id, kind="mindmap", skill="Mindmap", content=content)

        if payload.kind == "podcast":
            prompt = build_podcast_script_prompt(payload.language)
            script = run_prompt_on_sources(
                sources=active,
                prompt=prompt,
                chat_history=[],
                provider=payload.provider,
                api_key=payload.api_key,
                gemini_model=payload.gemini_model,
                ollama_url=payload.ollama_url,
                ollama_model=payload.ollama_model,
            )
            audio_file = generate_podcast_audio(script, language=payload.language)
            return db.save_studio_output(
                nb_id, kind="podcast", skill="Audio Overview", content=script, audio_file=audio_file
            )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    raise HTTPException(status_code=400, detail="Unknown studio kind")


@app.post("/api/notebooks/{nb_id}/chat")
def chat_notebook(nb_id: str, payload: ChatRequest):
    active = _active_sources_or_400(nb_id)
    nb = db.get_notebook_detail(nb_id)
    history = nb["messages"] if nb else []

    skill_inst = (
        payload.custom_skill
        if payload.skill == "Custom Skill"
        else AGENT_SKILLS.get(payload.skill, {}).get("instruction", "")
    )
    try:
        reply = run_prompt_on_sources(
            sources=active,
            prompt=payload.question,
            chat_history=history,
            provider=payload.provider,
            api_key=payload.api_key,
            gemini_model=payload.gemini_model,
            ollama_url=payload.ollama_url,
            ollama_model=payload.ollama_model,
            extra_instruction=skill_inst,
        )
    except HTTPException:
        raise
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))

    db.add_message(nb_id, "user", payload.question)
    assistant_msg = db.add_message(nb_id, "assistant", reply)
    return assistant_msg


@app.delete("/api/notebooks/{nb_id}/chat")
def reset_chat(nb_id: str):
    db.clear_messages(nb_id)
    return {"ok": True}
