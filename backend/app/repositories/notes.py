from __future__ import annotations
from psycopg import Connection
from psycopg.rows import class_row

from app.models.note import Note

_COLUMNS = "id, notebook_id, user_id, title, content, created_at, updated_at"


def create(
    conn: Connection,
    *,
    notebook_id: int,
    user_id: int,
    title: str,
    content: str,
) -> Note:
    with conn.cursor(row_factory=class_row(Note)) as cur:
        cur.execute(
            f"""
            INSERT INTO notes (notebook_id, user_id, title, content)
            VALUES (%s, %s, %s, %s)
            RETURNING {_COLUMNS}
            """,
            (notebook_id, user_id, title.strip(), content.strip()),
        )
        return cur.fetchone()


def list_for_notebook(conn: Connection, notebook_id: int, user_id: int) -> list[Note]:
    with conn.cursor(row_factory=class_row(Note)) as cur:
        cur.execute(
            f"""
            SELECT {_COLUMNS}
            FROM notes
            WHERE notebook_id = %s AND user_id = %s
            ORDER BY created_at DESC
            """,
            (notebook_id, user_id),
        )
        return cur.fetchall()


def delete(conn: Connection, note_id: int, user_id: int) -> bool:
    with conn.cursor() as cur:
        cur.execute(
            "DELETE FROM notes WHERE id = %s AND user_id = %s",
            (note_id, user_id),
        )
        return cur.rowcount > 0
