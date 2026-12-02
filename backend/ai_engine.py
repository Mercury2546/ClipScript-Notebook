"""Unified AI Engine supporting Gemini (with Map-Reduce for long sources) and Ollama."""

from __future__ import annotations

import os
from typing import Iterable

import requests
from google import genai
from google.genai import types

DEFAULT_GEMINI_MODEL = "gemini-3.5-flash-lite"
AVAILABLE_GEMINI_MODELS = [
    "gemini-3.5-flash-lite",
    "gemini-3.5-flash",
    "gemini-3.5-pro",
]
OLLAMA_BASE_URL = "http://localhost:11434"
MAX_SINGLE_PASS_CHARS = 95_000

SYSTEM_INSTRUCTION = """You are a source-grounded research assistant similar to NotebookLM.
Rules:
1. Answer based strictly on the provided sources. If the sources do not contain the answer, state that clearly.
2. Cite the source title and timestamp (e.g. [04:15]) or page number (e.g. [Page 2]) when referencing details.
3. Reply in the user's requested language."""


def build_sources_context(sources: Iterable[dict]) -> str:
    blocks = []
    for idx, src in enumerate(sources, start=1):
        blocks.append(f"=== SOURCE {idx}: {src['title']} ({src['kind']}) ===\n{src['content']}")
    return "\n\n".join(blocks)


def _chunk_text(text: str, chunk_size: int = 80_000) -> list[str]:
    return [text[i : i + chunk_size] for i in range(0, len(text), chunk_size)]


def _call_gemini(
    api_key: str,
    model: str,
    contents: list[types.Content],
    system_instruction: str,
) -> str:
    client = genai.Client(api_key=api_key.strip())
    resp = client.models.generate_content(
        model=model,
        contents=contents,
        config=types.GenerateContentConfig(
            system_instruction=system_instruction,
            temperature=0.3,
        ),
    )
    return (resp.text or "").strip()


def _call_ollama(
    base_url: str,
    model: str,
    messages: list[dict],
) -> str:
    resp = requests.post(
        f"{base_url.rstrip('/')}/api/chat",
        json={"model": model, "messages": messages, "stream": False},
        timeout=300,
    )
    resp.raise_for_status()
    return (resp.json().get("message", {}).get("content") or "").strip()


def list_ollama_models(base_url: str = OLLAMA_BASE_URL) -> list[str]:
    try:
        resp = requests.get(f"{base_url.rstrip('/')}/api/tags", timeout=2)
        resp.raise_for_status()
        return [m["name"] for m in resp.json().get("models", []) if "name" in m]
    except Exception:
        return []


def run_prompt_on_sources(
    sources: list[dict],
    prompt: str,
    chat_history: list[dict],
    provider: str = "gemini",
    api_key: str = "",
    gemini_model: str = DEFAULT_GEMINI_MODEL,
    ollama_url: str = OLLAMA_BASE_URL,
    ollama_model: str = "qwen2.5:3b",
    extra_instruction: str = "",
) -> str:
    """Run a prompt grounded in sources, automatically using Map-Reduce if sources are huge."""
    sys_inst = SYSTEM_INSTRUCTION
    if extra_instruction.strip():
        sys_inst = f"{SYSTEM_INSTRUCTION}\n\nActive AI Agent Skill:\n{extra_instruction.strip()}"

    context_text = build_sources_context(sources)
    resolved_key = api_key.strip() or os.getenv("GEMINI_API_KEY", "").strip()

    if provider == "gemini":
        if not resolved_key:
            raise ValueError("กรุณาใส่ Gemini API Key หรือสลับเป็นโหมด Ollama")

        # Map-Reduce automatically if context is very large (prevents Free Tier TPM errors)
        if len(context_text) > MAX_SINGLE_PASS_CHARS and not chat_history:
            chunks = _chunk_text(context_text, chunk_size=75_000)
            partial_notes: list[str] = []
            for idx, chunk in enumerate(chunks, start=1):
                map_contents = [
                    types.Content(
                        role="user",
                        parts=[
                            types.Part.from_text(
                                text=(
                                    f"Extract all key points, facts, commands/code, and [MM:SS] timestamps "
                                    f"from Part {idx}/{len(chunks)} of the sources:\n\n{chunk}"
                                )
                            )
                        ],
                    )
                ]
                partial_notes.append(_call_gemini(resolved_key, gemini_model, map_contents, sys_inst))
            context_text = "\n\n".join(
                f"=== PART {i} NOTES ===\n{n}" for i, n in enumerate(partial_notes, start=1)
            )

        contents: list[types.Content] = [
            types.Content(
                role="user",
                parts=[types.Part.from_text(text=f"Here are the notebook sources:\n\n{context_text[:110_000]}")],
            ),
            types.Content(
                role="model",
                parts=[types.Part.from_text(text="รับทราบครับ พร้อมวิเคราะห์และตอบคำถามโดยอ้างอิงจากแหล่งข้อมูลนี้")],
            ),
        ]
        for msg in chat_history[-10:]:
            role = "user" if msg["role"] == "user" else "model"
            contents.append(types.Content(role=role, parts=[types.Part.from_text(text=msg["content"])]))
        contents.append(types.Content(role="user", parts=[types.Part.from_text(text=prompt)]))
        return _call_gemini(resolved_key, gemini_model, contents, sys_inst)

    # Ollama
    messages = [
        {"role": "system", "content": sys_inst},
        {"role": "user", "content": f"Here are the notebook sources:\n\n{context_text[:32_000]}"},
        {"role": "assistant", "content": "รับทราบครับ พร้อมตอบคำถามจากแหล่งข้อมูลนี้"},
    ]
    for msg in chat_history[-8:]:
        role = "user" if msg["role"] == "user" else "assistant"
        messages.append({"role": role, "content": msg["content"]})
    messages.append({"role": "user", "content": prompt})
    return _call_ollama(ollama_url, ollama_model, messages)


def transcribe_youtube_with_gemini(
    youtube_url: str,
    api_key: str = "",
    model: str = DEFAULT_GEMINI_MODEL,
) -> str:
    """Ask Gemini to transcribe/extract key timestamped content directly from a YouTube URL."""
    resolved_key = api_key.strip() or os.getenv("GEMINI_API_KEY", "").strip()
    if not resolved_key:
        raise ValueError("ต้องใส่ GEMINI_API_KEY บน Render เพื่อถอดความวิดีโอ YouTube บน Cloud")

    client = genai.Client(api_key=resolved_key)
    prompt = (
        "Transcribe and extract all spoken content, key concepts, and code/commands shown in this video "
        "in its original language (keep Thai in Thai). "
        "Format every section with timestamps like [MM:SS] or [HH:MM:SS] at the start of each line."
    )
    resp = client.models.generate_content(
        model=model,
        contents=[
            types.Content(
                role="user",
                parts=[
                    types.Part.from_uri(file_uri=youtube_url, mime_type="video/*"),
                    types.Part.from_text(text=prompt),
                ],
            )
        ],
    )
    return (resp.text or "").strip()
