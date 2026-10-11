"""
Steve Engine Memory Subsystem
Implements persistent storage for memories with SQLite backing and sensitive credential filtering.
Provides handlers for remember(fact), recall(query), and forget(id).
"""

import os
import re
import sqlite3
import uuid
from datetime import datetime, timezone
from typing import Dict, Any, List, Optional

DB_PATH = os.path.join(os.path.dirname(__file__), "..", "steve_memory.sqlite3")

# Sensitive Data Patterns to Reject
SENSITIVE_PATTERNS = [
    (re.compile(r"sk-[a-zA-Z0-9_-]{20,}", re.IGNORECASE), "OpenAI API Key"),
    (re.compile(r"AIza[0-9A-Za-z-_]{35}", re.IGNORECASE), "Google API Key"),
    (re.compile(r"gh[pousr]_[A-Za-z0-9_]{36,}", re.IGNORECASE), "GitHub Personal Access Token"),
    (re.compile(r"AKIA[0-9A-Z]{16}", re.IGNORECASE), "AWS Access Key ID"),
    (re.compile(r"xox[baprs]-[0-9a-zA-Z]{10,}", re.IGNORECASE), "Slack Token"),
    (re.compile(r"\b\d{9,10}:[A-Za-z0-9_-]{35}\b", re.IGNORECASE), "Telegram Bot Token"),
    (re.compile(r"eyJ[A-Za-z0-9_-]{10,}\.eyJ[A-Za-z0-9_-]{10,}\.[A-Za-z0-9_-]{10,}", re.IGNORECASE), "JWT Bearer Token"),
    (re.compile(r"-----BEGIN [A-Z ]*PRIVATE KEY-----", re.IGNORECASE), "Cryptographic Private Key"),
    (re.compile(r"(?:password|passwd|pwd)\s*(?:is|=|:)\s*['\"]?[^\s'\"]{4,}['\"]?", re.IGNORECASE), "Plaintext Password"),
    (re.compile(r"(?:api[_-]?key|secret[_-]?key|auth[_-]?token)\s*(?:is|=|:)\s*['\"]?[^\s'\"]{8,}['\"]?", re.IGNORECASE), "Secret Key"),
    (re.compile(r"bearer\s+[a-zA-Z0-9._~+/-]+=*", re.IGNORECASE), "Bearer Authorization Token"),
]

def check_sensitive_content(content: str) -> None:
    """Raises ValueError if any credential, password, or token pattern matches."""
    if not content:
        return
    for pattern, label in SENSITIVE_PATTERNS:
        if pattern.search(content):
            raise ValueError(f"Security Filter Rejection: Detected sensitive credential ({label}). Steve never stores passwords, API keys, or tokens in memory.")

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    with conn:
        conn.execute("""
            CREATE TABLE IF NOT EXISTS memories (
                id TEXT PRIMARY KEY,
                fact TEXT NOT NULL,
                category TEXT DEFAULT 'general',
                source TEXT DEFAULT 'user',
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
        """)
    return conn

def remember(fact: str, category: str = "general", source: str = "user", **kwargs) -> Dict[str, Any]:
    """Records a validated fact into persistent memory."""
    clean_fact = fact.strip()
    if not clean_fact:
        raise ValueError("Fact cannot be empty.")

    check_sensitive_content(clean_fact)

    mem_id = f"mem-{uuid.uuid4().hex[:10]}"
    now = datetime.now(timezone.utc).isoformat()

    conn = get_db()
    with conn:
        conn.execute(
            "INSERT INTO memories (id, fact, category, source, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)",
            (mem_id, clean_fact, category.strip(), source.strip(), now, now)
        )

    return {
        "id": mem_id,
        "fact": clean_fact,
        "category": category,
        "created_at": now,
        "status": "stored"
    }

def recall(query: str = "", limit: int = 5, **kwargs) -> Dict[str, Any]:
    """Retrieves the top matching memories for a query."""
    conn = get_db()
    clean_q = query.strip().lower()

    if clean_q:
        words = [w for w in re.sub(r"[^a-z0-9\s]", " ", clean_q).split() if len(w) > 2]
        if words:
            like_clauses = " OR ".join(["LOWER(fact) LIKE ? OR LOWER(category) LIKE ?" for _ in words])
            params = []
            for w in words:
                params.extend([f"%{w}%", f"%{w}%"])
            params.append(limit)
            sql = f"SELECT * FROM memories WHERE {like_clauses} ORDER BY created_at DESC LIMIT ?"
            cursor = conn.execute(sql, params)
            rows = cursor.fetchall()
        else:
            cursor = conn.execute("SELECT * FROM memories ORDER BY created_at DESC LIMIT ?", (limit,))
            rows = cursor.fetchall()
    else:
        cursor = conn.execute("SELECT * FROM memories ORDER BY created_at DESC LIMIT ?", (limit,))
        rows = cursor.fetchall()

    results = []
    for r in rows:
        results.append({
            "id": r["id"],
            "fact": r["fact"],
            "category": r["category"],
            "created_at": r["created_at"]
        })

    formatted_context = ""
    if results:
        formatted_context = "Persistent Memories & Context:\n" + "\n".join(
            [f"{i+1}. [{m['category']}] {m['fact']}" for i, m in enumerate(results)]
        )

    return {
        "count": len(results),
        "memories": results,
        "formatted_context": formatted_context
    }

def forget(id: str, **kwargs) -> Dict[str, Any]:
    """Deletes a memory record by ID."""
    clean_id = id.strip()
    if not clean_id:
        raise ValueError("Memory ID is required.")

    conn = get_db()
    with conn:
        cursor = conn.execute("DELETE FROM memories WHERE id = ?", (clean_id,))
        deleted = cursor.rowcount > 0

    return {
        "id": clean_id,
        "deleted": deleted,
        "status": "removed" if deleted else "not_found"
    }
