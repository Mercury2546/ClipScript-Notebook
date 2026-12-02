"""Two-host Audio Overview / Podcast generator using Edge-TTS and ffmpeg."""

from __future__ import annotations

import asyncio
import re
import subprocess
import tempfile
import uuid
from pathlib import Path

import edge_tts

AUDIO_OUT_DIR = Path(__file__).resolve().parent / "audio_outputs"
AUDIO_OUT_DIR.mkdir(parents=True, exist_ok=True)

VOICES = {
    "th": {
        "HOST_A": "th-TH-NiwatNeural",
        "HOST_B": "th-TH-PremwadeeNeural",
    },
    "en": {
        "HOST_A": "en-US-GuyNeural",
        "HOST_B": "en-US-JennyNeural",
    },
}


def parse_dialogue(script: str) -> list[tuple[str, str]]:
    """Parse lines prefixed with HOST_A: or HOST_B: into (speaker, text) pairs."""
    turns: list[tuple[str, str]] = []
    for raw_line in script.splitlines():
        line = raw_line.strip()
        if not line:
            continue
        match = re.match(r"^(HOST_A|HOST_B|A|B)\s*:\s*(.+)$", line, flags=re.IGNORECASE)
        if match:
            tag = match.group(1).upper()
            speaker = "HOST_A" if tag in {"HOST_A", "A"} else "HOST_B"
            text = match.group(2).strip().strip('"')
            if text:
                turns.append((speaker, text))
        elif turns:
            speaker, prev = turns[-1]
            turns[-1] = (speaker, f"{prev} {line}")
    return turns


async def _synthesize_turns(turns: list[tuple[str, str]], lang: str, tmp_dir: Path) -> list[Path]:
    voice_map = VOICES["en"] if lang == "en" else VOICES["th"]
    clips: list[Path] = []
    for idx, (speaker, text) in enumerate(turns):
        voice = voice_map.get(speaker, voice_map["HOST_A"])
        out_file = tmp_dir / f"turn_{idx:03d}.mp3"
        communicate = edge_tts.Communicate(text, voice)
        await communicate.save(str(out_file))
        if out_file.exists() and out_file.stat().st_size > 0:
            clips.append(out_file)
    return clips


def generate_podcast_audio(script: str, language: str = "ภาษาไทย") -> str:
    """Synthesize a two-host podcast MP3 from script and return filename."""
    lang_code = "en" if language == "English" else "th"
    turns = parse_dialogue(script)
    if not turns:
        raise ValueError("ไม่พบบทสนทนา HOST_A / HOST_B ในสคริปต์")

    filename = f"podcast_{uuid.uuid4().hex[:10]}.mp3"
    final_path = AUDIO_OUT_DIR / filename

    with tempfile.TemporaryDirectory() as tmp:
        tmp_dir = Path(tmp)
        clips = asyncio.run(_synthesize_turns(turns, lang_code, tmp_dir))
        if not clips:
            raise RuntimeError("Edge-TTS failed to synthesize any audio turns.")

        concat_list = tmp_dir / "concat.txt"
        concat_list.write_text(
            "\n".join(f"file '{c.as_posix()}'" for c in clips),
            encoding="utf-8",
        )
        cmd = [
            "ffmpeg",
            "-y",
            "-f",
            "concat",
            "-safe",
            "0",
            "-i",
            str(concat_list),
            "-c:a",
            "libmp3lame",
            "-b:a",
            "128k",
            str(final_path),
        ]
        res = subprocess.run(cmd, capture_output=True, text=True, check=False)
        if res.returncode != 0 or not final_path.exists():
            raise RuntimeError(f"ffmpeg concat failed: {res.stderr.strip()}")

    return filename
