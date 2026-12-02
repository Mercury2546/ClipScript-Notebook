"""Dual SQLite (local) / PostgreSQL (cloud DATABASE_URL) storage for ClipScript Notebook."""

from __future__ import annotations

import os
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime
from pathlib import Path
from typing import Iterator, Optional

DB_PATH = Path(__file__).resolve().parent / "clipscript.db"


def _db_url() -> str:
    return os.getenv("DATABASE_URL", "").strip()


def _is_pg() -> bool:
    url = _db_url()
    return url.startswith("postgres://") or url.startswith("postgresql://")


def _ph(sql: str) -> str:
    """Convert '?' placeholders to '%s' when running on PostgreSQL."""
    return sql.replace("?", "%s") if _is_pg() else sql


def _now() -> str:
    return datetime.now().strftime("%Y-%m-%d %H:%M")


@contextmanager
def get_conn() -> Iterator[tuple]:
    """Yield (conn, is_postgres) and commit on exit."""
    if _is_pg():
        import psycopg
        from psycopg.rows import dict_row

        conn = psycopg.connect(_db_url(), row_factory=dict_row)
        try:
            yield conn, True
            conn.commit()
        finally:
            conn.close()
    else:
        conn = sqlite3.connect(DB_PATH)
        conn.row_factory = sqlite3.Row
        conn.execute("PRAGMA foreign_keys = ON;")
        try:
            yield conn, False
            conn.commit()
        finally:
            conn.close()


def init_db() -> None:
    statements = [
        """
        CREATE TABLE IF NOT EXISTS notebooks (
            id TEXT PRIMARY KEY,
            title TEXT NOT NULL,
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS sources (
            id TEXT PRIMARY KEY,
            notebook_id TEXT NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
            title TEXT NOT NULL,
            kind TEXT NOT NULL,
            url TEXT DEFAULT '',
            method TEXT NOT NULL,
            content TEXT NOT NULL,
            active INTEGER NOT NULL DEFAULT 1,
            created_at TEXT NOT NULL
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS messages (
            id TEXT PRIMARY KEY,
            notebook_id TEXT NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
            role TEXT NOT NULL,
            content TEXT NOT NULL,
            created_at TEXT NOT NULL
        )
        """,
        """
        CREATE TABLE IF NOT EXISTS studio_outputs (
            id TEXT PRIMARY KEY,
            notebook_id TEXT NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
            kind TEXT NOT NULL,
            skill TEXT NOT NULL,
            content TEXT NOT NULL,
            audio_file TEXT DEFAULT '',
            created_at TEXT NOT NULL
        )
        """,
    ]
    with get_conn() as (conn, _is_pg_flag):
        for stmt in statements:
            conn.execute(stmt)


def list_notebooks() -> list[dict]:
    with get_conn() as (conn, _):
        rows = conn.execute(
            """
            SELECT n.id, n.title, n.created_at, n.updated_at, COUNT(s.id) AS source_count
            FROM notebooks n
            LEFT JOIN sources s ON s.notebook_id = n.id
            GROUP BY n.id, n.title, n.created_at, n.updated_at
            ORDER BY n.updated_at DESC
            """
        ).fetchall()
        return [dict(r) for r in rows]


def create_notebook(title: str) -> dict:
    nb_id = uuid.uuid4().hex[:10]
    now = _now()
    clean_title = title.strip() or "Notebook ใหม่"
    with get_conn() as (conn, _):
        conn.execute(
            _ph("INSERT INTO notebooks (id, title, created_at, updated_at) VALUES (?, ?, ?, ?)"),
            (nb_id, clean_title, now, now),
        )
    return {"id": nb_id, "title": clean_title, "created_at": now, "updated_at": now, "source_count": 0}


def rename_notebook(nb_id: str, title: str) -> None:
    with get_conn() as (conn, _):
        conn.execute(
            _ph("UPDATE notebooks SET title = ?, updated_at = ? WHERE id = ?"),
            (title.strip(), _now(), nb_id),
        )


def delete_notebook(nb_id: str) -> None:
    with get_conn() as (conn, _):
        conn.execute(_ph("DELETE FROM notebooks WHERE id = ?"), (nb_id,))


def get_notebook_detail(nb_id: str) -> Optional[dict]:
    with get_conn() as (conn, _):
        nb = conn.execute(_ph("SELECT * FROM notebooks WHERE id = ?"), (nb_id,)).fetchone()
        if not nb:
            return None
        sources = conn.execute(
            _ph("SELECT * FROM sources WHERE notebook_id = ? ORDER BY created_at DESC"), (nb_id,)
        ).fetchall()
        messages = conn.execute(
            _ph("SELECT * FROM messages WHERE notebook_id = ? ORDER BY id ASC"), (nb_id,)
        ).fetchall()
        outputs = conn.execute(
            _ph("SELECT * FROM studio_outputs WHERE notebook_id = ? ORDER BY created_at DESC"), (nb_id,)
        ).fetchall()
        return {
            **dict(nb),
            "sources": [{**dict(s), "active": bool(s["active"])} for s in sources],
            "messages": [dict(m) for m in messages],
            "studio_outputs": [dict(o) for o in outputs],
        }


def add_source(notebook_id: str, title: str, kind: str, url: str, method: str, content: str) -> dict:
    src_id = uuid.uuid4().hex[:10]
    now = _now()
    with get_conn() as (conn, _):
        conn.execute(
            _ph(
                "INSERT INTO sources (id, notebook_id, title, kind, url, method, content, active, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?, 1, ?)"
            ),
            (src_id, notebook_id, title, kind, url, method, content, now),
        )
        conn.execute(_ph("UPDATE notebooks SET updated_at = ? WHERE id = ?"), (now, notebook_id))
    return {
        "id": src_id,
        "notebook_id": notebook_id,
        "title": title,
        "kind": kind,
        "url": url,
        "method": method,
        "content": content,
        "active": True,
        "created_at": now,
    }


def toggle_source(source_id: str, active: bool) -> None:
    with get_conn() as (conn, _):
        conn.execute(_ph("UPDATE sources SET active = ? WHERE id = ?"), (1 if active else 0, source_id))


def delete_source(source_id: str) -> None:
    with get_conn() as (conn, _):
        conn.execute(_ph("DELETE FROM sources WHERE id = ?"), (source_id,))


def add_message(notebook_id: str, role: str, content: str) -> dict:
    msg_id = uuid.uuid4().hex[:10]
    now = _now()
    with get_conn() as (conn, _):
        conn.execute(
            _ph("INSERT INTO messages (id, notebook_id, role, content, created_at) VALUES (?, ?, ?, ?, ?)"),
            (msg_id, notebook_id, role, content, now),
        )
    return {"id": msg_id, "notebook_id": notebook_id, "role": role, "content": content, "created_at": now}


def clear_messages(notebook_id: str) -> None:
    with get_conn() as (conn, _):
        conn.execute(_ph("DELETE FROM messages WHERE notebook_id = ?"), (notebook_id,))


def save_studio_output(notebook_id: str, kind: str, skill: str, content: str, audio_file: str = "") -> dict:
    out_id = uuid.uuid4().hex[:10]
    now = _now()
    with get_conn() as (conn, _):
        conn.execute(
            _ph(
                "INSERT INTO studio_outputs (id, notebook_id, kind, skill, content, audio_file, created_at) "
                "VALUES (?, ?, ?, ?, ?, ?, ?)"
            ),
            (out_id, notebook_id, kind, skill, content, audio_file, now),
        )
        conn.execute(_ph("UPDATE notebooks SET updated_at = ? WHERE id = ?"), (now, notebook_id))
    return {
        "id": out_id,
        "notebook_id": notebook_id,
        "kind": kind,
        "skill": skill,
        "content": content,
        "audio_file": audio_file,
        "created_at": now,
    }
