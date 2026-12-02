"""Media and document extraction utilities for ClipScript Notebook."""

from __future__ import annotations

import io
import re
import subprocess
from pathlib import Path
from typing import Optional
from urllib.parse import parse_qs, unquote, urlparse

from pypdf import PdfReader


def extract_youtube_id(url: str) -> Optional[str]:
    """Extract the 11-character YouTube video ID from various URL formats."""
    url = url.strip()
    if not url:
        return None

    parsed = urlparse(url)
    host = parsed.netloc.lower()

    if "google." in host and parsed.path == "/url":
        qs = parse_qs(parsed.query)
        target = qs.get("q") or qs.get("url")
        if target:
            return extract_youtube_id(unquote(target[0]))

    if "youtu.be" in host:
        vid = parsed.path.lstrip("/").split("/")[0]
        return vid or None

    if "youtube.com" in host or "youtube-nocookie.com" in host:
        if parsed.path == "/watch":
            qs = parse_qs(parsed.query)
            return qs.get("v", [None])[0]
        match = re.match(r"^/(?:embed|shorts|live|v)/([^/?&]+)", parsed.path)
        if match:
            return match.group(1)

    return None


def format_timestamp(seconds: float) -> str:
    total = int(seconds)
    hrs, rem = divmod(total, 3600)
    mins, secs = divmod(rem, 60)
    if hrs > 0:
        return f"{hrs:02d}:{mins:02d}:{secs:02d}"
    return f"{mins:02d}:{secs:02d}"


def fetch_youtube_transcript(video_id: str) -> Optional[str]:
    try:
        from youtube_transcript_api import YouTubeTranscriptApi
    except ImportError:
        return None

    preferred_langs = ["th", "en", "en-US", "en-GB"]
    snippets = None

    try:
        api = YouTubeTranscriptApi()
        if hasattr(api, "list"):
            transcript_list = api.list(video_id)
            try:
                transcript = transcript_list.find_transcript(preferred_langs)
            except Exception:
                transcript = next(iter(transcript_list), None)
            if transcript is not None:
                fetched = transcript.fetch()
                snippets = [
                    {"start": getattr(s, "start", 0.0), "text": getattr(s, "text", "")}
                    for s in fetched
                ]
    except Exception:
        snippets = None

    if snippets is None:
        try:
            if hasattr(YouTubeTranscriptApi, "list_transcripts"):
                t_list = YouTubeTranscriptApi.list_transcripts(video_id)
                try:
                    t = t_list.find_transcript(preferred_langs)
                except Exception:
                    t = next(iter(t_list), None)
                if t is not None:
                    snippets = t.fetch()
        except Exception:
            snippets = None

    if not snippets:
        return None

    lines = []
    for item in snippets:
        text = str(item.get("text", "")).replace("\n", " ").strip()
        if text:
            ts = format_timestamp(float(item.get("start", 0.0)))
            lines.append(f"[{ts}] {text}")
    if lines:
        return "\n".join(lines)

    # Fallback: try fetching subtitles via yt-dlp with android/tv client
    return _fetch_subtitles_ytdlp(f"https://www.youtube.com/watch?v={video_id}")


def _fetch_subtitles_ytdlp(url: str) -> Optional[str]:
    """Fetch YouTube auto/manual subtitles via yt-dlp without downloading video."""
    try:
        import json
        import tempfile
        import yt_dlp

        with tempfile.TemporaryDirectory() as tmp:
            opts = {
                "skip_download": True,
                "writesubtitles": True,
                "writeautomaticsub": True,
                "subtitleslangs": ["th", "en"],
                "subtitlesformat": "json3",
                "outtmpl": str(Path(tmp) / "%(id)s.%(ext)s"),
                "extractor_args": {"youtube": {"player_client": ["android", "tv"]}},
                "quiet": True,
                "no_warnings": True,
            }
            with yt_dlp.YoutubeDL(opts) as ydl:
                ydl.download([url])

            sub_files = list(Path(tmp).glob("*.json3"))
            if not sub_files:
                return None
            data = json.loads(sub_files[0].read_text(encoding="utf-8"))
            lines = []
            for ev in data.get("events", []):
                segs = ev.get("segs")
                if not segs:
                    continue
                text = "".join(s.get("utf8", "") for s in segs).replace("\n", " ").strip()
                if text:
                    ts = format_timestamp(float(ev.get("tStartMs", 0)) / 1000.0)
                    lines.append(f"[{ts}] {text}")
            return "\n".join(lines) if lines else None
    except Exception:
        return None


def get_youtube_title(url: str) -> str:
    try:
        import yt_dlp

        opts = {"quiet": True, "no_warnings": True, "skip_download": True}
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=False)
            return info.get("title") or url
    except Exception:
        return url


def download_youtube_audio(url: str, out_dir: Path) -> tuple[Path, str]:
    import yt_dlp

    out_dir.mkdir(parents=True, exist_ok=True)
    opts = {
        "format": "bestaudio[ext=m4a]/bestaudio/best",
        "outtmpl": str(out_dir / "%(id)s.%(ext)s"),
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
    }
    with yt_dlp.YoutubeDL(opts) as ydl:
        info = ydl.extract_info(url, download=True)
        title = info.get("title") or info.get("id") or "YouTube Video"
        filepath = Path(ydl.prepare_filename(info))
        return filepath, title


def extract_audio_from_video(video_path: Path, out_dir: Path) -> Path:
    out_dir.mkdir(parents=True, exist_ok=True)
    audio_path = out_dir / f"{video_path.stem}.mp3"
    cmd = [
        "ffmpeg", "-y", "-i", str(video_path),
        "-vn", "-acodec", "libmp3lame", "-ar", "16000", "-ac", "1", "-b:a", "48k",
        str(audio_path),
    ]
    result = subprocess.run(cmd, capture_output=True, text=True, check=False)
    if result.returncode != 0 or not audio_path.exists():
        raise RuntimeError(f"ffmpeg failed: {result.stderr.strip()}")
    return audio_path


def transcribe_audio_offline(
    audio_path: Path,
    model_size: str = "small",
    language: Optional[str] = None,
) -> tuple[str, str]:
    from faster_whisper import WhisperModel

    model = None
    device_used = "cpu"
    for device, compute_type in [("cuda", "int8_float16"), ("cuda", "float16"), ("cpu", "int8")]:
        try:
            model = WhisperModel(model_size, device=device, compute_type=compute_type)
            device_used = device
            break
        except Exception:
            continue

    if model is None:
        raise RuntimeError("Could not initialize Faster-Whisper model on GPU or CPU.")

    kwargs = {"vad_filter": True}
    if language and language != "auto":
        kwargs["language"] = language

    segments, _ = model.transcribe(str(audio_path), **kwargs)
    lines = []
    for seg in segments:
        text = seg.text.strip()
        if text:
            ts = format_timestamp(seg.start)
            lines.append(f"[{ts}] {text}")
    return "\n".join(lines), device_used


def extract_pdf_text(pdf_bytes: bytes) -> str:
    reader = PdfReader(io.BytesIO(pdf_bytes))
    pages = []
    for idx, page in enumerate(reader.pages, start=1):
        text = (page.extract_text() or "").strip()
        if text:
            pages.append(f"[Page {idx}]\n{text}")
    return "\n\n".join(pages)
