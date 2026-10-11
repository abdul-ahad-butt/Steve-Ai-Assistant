"""
Engine Lessons Logging Subsystem
Logs autonomous reflection lessons after task completion to SQLite and syncs with D1.
"""

import os
import sqlite3
import uuid
from datetime import datetime, timezone
from typing import Dict, Any, List

DB_PATH = os.path.join(os.path.dirname(__file__), "..", "steve_memory.sqlite3")

def get_lessons_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    with conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS lessons (
                id TEXT PRIMARY KEY,
                task_query TEXT NOT NULL,
                what_worked TEXT NOT NULL,
                what_failed TEXT DEFAULT '',
                what_to_do_differently TEXT DEFAULT '',
                created_at TEXT NOT NULL
            )
        """)
    return conn

def record_lesson(
    task_query: str,
    what_worked: str,
    what_failed: str = "",
    what_to_do_differently: str = ""
) -> Dict[str, Any]:
    """Records one post-task reflection lesson."""
    conn = get_lessons_db()
    lesson_id = f"lsn-{uuid.uuid4().hex[:10]}"
    now = datetime.now(timezone.utc).isoformat()

    with conn:
        conn.execute(
            "INSERT INTO lessons (id, task_query, what_worked, what_failed, what_to_do_differently, created_at) VALUES (?, ?, ?, ?, ?, ?)",
            (lesson_id, task_query.strip(), what_worked.strip(), what_failed.strip(), what_to_do_differently.strip(), now)
        )

    return {
        "id": lesson_id,
        "task_query": task_query,
        "what_worked": what_worked,
        "what_failed": what_failed,
        "what_to_do_differently": what_to_do_differently,
        "created_at": now
    }

def list_lessons(limit: int = 50) -> List[Dict[str, Any]]:
    """Returns past lessons recorded from reflections."""
    conn = get_lessons_db()
    cursor = conn.execute("SELECT * FROM lessons ORDER BY created_at DESC LIMIT ?", (limit,))
    rows = cursor.fetchall()
    return [
        {
            "id": r["id"],
            "task_query": r["task_query"],
            "what_worked": r["what_worked"],
            "what_failed": r["what_failed"],
            "what_to_do_differently": r["what_to_do_differently"],
            "created_at": r["created_at"]
        }
        for r in rows
    ]

def search_lessons(query: str, limit: int = 5) -> List[Dict[str, Any]]:
    """Searches past lessons matching a topic or keyword."""
    conn = get_lessons_db()
    clean_q = f"%{query.strip().lower()}%"
    cursor = conn.execute(
        "SELECT * FROM lessons WHERE LOWER(task_query) LIKE ? OR LOWER(what_worked) LIKE ? OR LOWER(what_failed) LIKE ? OR LOWER(what_to_do_differently) LIKE ? ORDER BY created_at DESC LIMIT ?",
        (clean_q, clean_q, clean_q, clean_q, limit)
    )
    rows = cursor.fetchall()
    return [
        {
            "id": r["id"],
            "task_query": r["task_query"],
            "what_worked": r["what_worked"],
            "what_failed": r["what_failed"],
            "what_to_do_differently": r["what_to_do_differently"],
            "created_at": r["created_at"]
        }
        for r in rows
    ]

