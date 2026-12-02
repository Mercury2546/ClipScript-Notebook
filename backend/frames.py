"""Extract key video frames at [MM:SS] timestamps without downloading full videos."""

from __future__ import annotations

import re
import subprocess
import uuid
from pathlib import Path
from typing import Optional

FRAMES_DIR = Path(__file__).resolve().parent / "frame_outputs"
FRAMES_DIR.mkdir(parents=True, exist_ok=True)


def parse_ts_seconds(ts: str) -> int:
    parts = [int(p) for p in ts.split(":")]
    if len(parts) == 2:
        return parts[0] * 60 + parts[1]
    if len(parts) == 3:
        return parts[0] * 3600 + parts[1] * 60 + parts[2]
    return 0


def _get_youtube_stream_url(yt_url: str) -> Optional[str]:
    """Resolve a direct MP4/video stream URL via yt-dlp without downloading."""
    try:
        import yt_dlp

        opts = {
            "format": "best[height<=720][ext=mp4]/best[height<=720]/best",
            "quiet": True,
            "no_warnings": True,
            "noplaylist": True,
        }
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(yt_url, download=False)
            return info.get("url")
    except Exception:
        return None


def capture_frame_at(stream_url: str, seconds: int) -> Optional[str]:
    """Capture a single JPEG frame at `seconds` using fast HTTP/file seek."""
    filename = f"frame_{uuid.uuid4().hex[:10]}.jpg"
    out_path = FRAMES_DIR / filename
    cmd = [
        "ffmpeg",
        "-y",
        "-ss",
        str(max(seconds, 0)),
        "-i",
        stream_url,
        "-frames:v",
        "1",
        "-vf",
        "scale=960:-2",
        "-q:v",
        "4",
        str(out_path),
    ]
    try:
        res = subprocess.run(cmd, capture_output=True, text=True, timeout=20, check=False)
        if res.returncode == 0 and out_path.exists() and out_path.stat().st_size > 1000:
            return filename
    except Exception:
        pass
    if out_path.exists():
        out_path.unlink(missing_ok=True)
    return None


def attach_frames_to_markdown(markdown: str, video_url: str, max_frames: int = 6) -> str:
    """Capture frames at key [MM:SS] timestamps in Markdown and embed them inline."""
    if not video_url:
        return markdown

    # Find unique timestamps spaced at least 90 seconds apart so frames show distinct scenes
    raw_matches = re.findall(r"\[(\d{1,2}:\d{2}(?::\d{2})?)\]", markdown)
    chosen: list[tuple[str, int]] = []
    for ts in raw_matches:
        sec = parse_ts_seconds(ts)
        if any(ts == c_ts for c_ts, _ in chosen):
            continue
        if chosen and abs(sec - chosen[-1][1]) < 90:
            continue
        chosen.append((ts, sec))
        if len(chosen) >= max_frames:
            break

    if not chosen:
        return markdown

    stream_url = _get_youtube_stream_url(video_url)
    if not stream_url:
        return markdown

    ts_to_file: dict[str, str] = {}
    for ts, sec in chosen:
        fname = capture_frame_at(stream_url, sec)
        if fname:
            ts_to_file[ts] = fname

    if not ts_to_file:
        return markdown

    # Insert image right after the first line/paragraph that mentions each chosen timestamp
    out_lines: list[str] = []
    inserted: set[str] = set()
    for line in markdown.splitlines():
        out_lines.append(line)
        for ts, fname in ts_to_file.items():
            if ts not in inserted and f"[{ts}]" in line:
                out_lines.append(f"\n![ภาพประกอบจากคลิปช่วง {ts}](/frames/{fname})\n")
                inserted.add(ts)
                break

    return "\n".join(out_lines)
