from __future__ import annotations
from psycopg import Connection
from psycopg.rows import class_row

from app.models.studio import StudioArtifact

_COLUMNS = "id, notebook_id, user_id, tool_id, title, content, model, created_at"


def create(
    conn: Connection,
    *,
    notebook_id: int,
    user_id: int,
    tool_id: str,
    title: str,
    content: str,
    model: str | None = None,
) -> StudioArtifact:
    with conn.cursor(row_factory=class_row(StudioArtifact)) as cur:
        cur.execute(
            f"""
            INSERT INTO studio_artifacts (notebook_id, user_id, tool_id, title, content, model)
            VALUES (%s, %s, %s, %s, %s, %s)
            RETURNING {_COLUMNS}
            """,
            (notebook_id, user_id, tool_id, title, content, model),
        )
        return cur.fetchone()


def list_for_notebook(conn: Connection, notebook_id: int, user_id: int) -> list[StudioArtifact]:
    with conn.cursor(row_factory=class_row(StudioArtifact)) as cur:
        cur.execute(
            f"""
            SELECT {_COLUMNS}
            FROM studio_artifacts
            WHERE notebook_id = %s AND user_id = %s
            ORDER BY created_at DESC
            """,
            (notebook_id, user_id),
        )
        return cur.fetchall()


def delete(conn: Connection, artifact_id: int, user_id: int) -> bool:
    with conn.cursor() as cur:
        cur.execute(
            "DELETE FROM studio_artifacts WHERE id = %s AND user_id = %s",
            (artifact_id, user_id),
        )
        return cur.rowcount > 0
