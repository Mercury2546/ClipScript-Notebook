"""AI Agent Skills and Studio prompt builders."""

from __future__ import annotations

AGENT_SKILLS: dict[str, dict[str, str]] = {
    "Study & Summary Agent": {
        "icon": "book-open",
        "description": "สรุปเนื้อหาอย่างเป็นระบบ แบ่งหัวข้อตามช่วงเวลา พร้อม Key Takeaways",
        "instruction": (
            "You are an expert Research & Study Agent. "
            "Organize the content into clear chapters with [MM:SS] timestamps, "
            "highlight core concepts, key takeaways, and practical insights."
        ),
    },
    "Tech & Code Extractor Agent": {
        "icon": "code-2",
        "description": "สกัดคำสั่ง CLI, Tech Stack, โค้ด และขั้นตอนปฏิบัติ",
        "instruction": (
            "You are a Senior Full-Stack Engineering Agent. "
            "Extract all technologies, libraries, architecture decisions, CLI commands, "
            "code patterns, and step-by-step implementation details with [MM:SS] timestamps."
        ),
    },
    "Content Creator Agent": {
        "icon": "pen-tool",
        "description": "แปลงเนื้อหาเป็นบทความ โพสต์โซเชียล หรือสคริปต์สรุปน่าอ่าน",
        "instruction": (
            "You are a Content Strategist & Writer Agent. "
            "Transform the source content into an engaging, well-structured article "
            "with a strong hook, clear sections, bulleted takeaways, and a concise conclusion."
        ),
    },
    "Quiz & Tutor Agent": {
        "icon": "help-circle",
        "description": "สร้างคำถามทบทวนความเข้าใจ / Flashcards พร้อมเฉลยอ้างอิง",
        "instruction": (
            "You are an Interactive Tutor Agent. "
            "Create 5-8 thoughtful review questions or flashcards based strictly on the sources, "
            "followed by a clearly separated Answer Key with [MM:SS] citations."
        ),
    },
}


def build_summary_prompt(
    skill_name: str,
    language: str,
    detail_level: str,
    custom_instruction: str = "",
) -> str:
    skill = AGENT_SKILLS.get(skill_name)
    skill_inst = custom_instruction.strip() if skill_name == "Custom Skill" else (
        skill["instruction"] if skill else ""
    )
    lang_text = "ภาษาไทย (ใช้คำศัพท์เทคนิคภาษาอังกฤษทับศัพท์ได้ตามความเหมาะสม)" if language == "ภาษาไทย" else "English"
    if detail_level == "สรุปละเอียด":
        detail_text = (
            "Comprehensive Deep-Dive: สรุปอย่างละเอียดทุกบท/หัวข้อ แยก Timeline ชัดเจน "
            "ใส่ตัวอย่าง คำอธิบายเชิงลึก ขั้นตอนปฏิบัติ และ Key Takeaways ครบถ้วน"
        )
    else:
        detail_text = (
            "Ultra-Concise Executive Summary: สรุปแบบกระชับที่สุด อ่านจบภายใน 30 วินาที — "
            "เริ่มด้วย 'สรุปสั้น 3 บรรทัด (TL;DR)' ตามด้วยประเด็นสำคัญเพียง 5–7 ข้อสั้น ๆ เท่านั้น ไม่ต้องลงรายละเอียดปลีกย่อย"
        )
    return (
        f"[AI Skill Role]\n{skill_inst}\n\n"
        f"[Output Requirements]\n"
        f"- Language: {lang_text}\n"
        f"- Detail Level: {detail_text}\n"
        f"- Include timestamps in [MM:SS] format whenever referencing parts of a video.\n"
        f"- Output clean Markdown."
    )


def build_mindmap_prompt(language: str) -> str:
    lang_text = "ภาษาไทย" if language == "ภาษาไทย" else "English"
    return (
        f"Create a clean Mermaid flowchart (`flowchart TD`) summarizing the main topics, "
        f"subtopics, and relationships from the provided sources in {lang_text}.\n"
        f"Rules:\n"
        f"1. Output ONLY the Mermaid code inside a ```mermaid ... ``` block.\n"
        f"2. Quote every node label containing spaces or special characters, e.g. A[\"Topic (Info)\"].\n"
        f"3. Keep labels concise (under 6 words each) and limit to 12-20 nodes for readability."
    )


def build_podcast_script_prompt(language: str) -> str:
    lang_text = "ภาษาไทยที่เป็นธรรมชาติ สนุก และฟังเพลิน" if language == "ภาษาไทย" else "natural, engaging conversational English"
    return (
        f"Write a lively 2-host podcast dialogue (Audio Overview) summarizing the key insights from the sources in {lang_text}.\n"
        f"Strict formatting rules:\n"
        f"- Use ONLY two speaker labels at the start of each line: `HOST_A:` and `HOST_B:`\n"
        f"- Write 10-14 short, natural back-and-forth turns (total around 2-3 minutes when spoken).\n"
        f"- Do NOT include stage directions, brackets, markdown bolding, or sound effects."
    )
