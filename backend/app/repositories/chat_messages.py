from __future__ import annotations
import json
from typing import Any
from psycopg import Connection
from psycopg.rows import dict_row

from app.models.rag import PersistedChatMessage, SourceReference


def create(
    conn: Connection,
    *,
    notebook_id: int,
    user_id: int,
    role: str,
    content: str,
    sources: list[SourceReference] | None = None,
    grounded: bool = False,
    retrieved_count: int = 0,
    model: str | None = None,
) -> PersistedChatMessage:
    sources_json = json.dumps([s.model_dump() for s in (sources or [])])
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """
            INSERT INTO chat_messages
                (notebook_id, user_id, role, content, sources, grounded, retrieved_count, model)
            VALUES (%s, %s, %s, %s, %s::jsonb, %s, %s, %s)
            RETURNING id, notebook_id, user_id, role, content, sources, grounded, retrieved_count, model, created_at
            """,
            (notebook_id, user_id, role, content, sources_json, grounded, retrieved_count, model),
        )
        row = cur.fetchone()
    return _row_to_model(row)


def list_for_notebook(conn: Connection, notebook_id: int, user_id: int) -> list[PersistedChatMessage]:
    with conn.cursor(row_factory=dict_row) as cur:
        cur.execute(
            """
            SELECT id, notebook_id, user_id, role, content, sources, grounded, retrieved_count, model, created_at
            FROM chat_messages
            WHERE notebook_id = %s AND user_id = %s
            ORDER BY created_at ASC, id ASC
            """,
            (notebook_id, user_id),
        )
        rows = cur.fetchall()
    return [_row_to_model(r) for r in rows]


def delete_for_notebook(conn: Connection, notebook_id: int, user_id: int) -> int:
    with conn.cursor() as cur:
        cur.execute(
            "DELETE FROM chat_messages WHERE notebook_id = %s AND user_id = %s",
            (notebook_id, user_id),
        )
        return cur.rowcount


def _row_to_model(row: dict[str, Any]) -> PersistedChatMessage:
    raw_sources = row.get("sources") or []
    if isinstance(raw_sources, str):
        raw_sources = json.loads(raw_sources)
    sources = [SourceReference(**s) for s in raw_sources]
    return PersistedChatMessage(
        id=row["id"],
        notebook_id=row["notebook_id"],
        user_id=row["user_id"],
        role=row["role"],
        content=row["content"],
        sources=sources,
        grounded=bool(row["grounded"]),
        retrieved_count=int(row["retrieved_count"]),
        model=row["model"],
        created_at=row["created_at"],
    )
