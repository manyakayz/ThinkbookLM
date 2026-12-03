from __future__ import annotations
from fastapi import APIRouter, Depends, HTTPException, status

from app.api.deps import get_current_user, verify_csrf
from app.models.note import Note, NoteCreate
from app.models.user import User
from app.repositories import notebooks as notebooks_repo
from app.repositories import notes as notes_repo
from app.services import db

router = APIRouter(tags=["notes"])


@router.get("/notebooks/{notebook_id}/notes", response_model=list[Note])
def list_notes(notebook_id: int, current_user: User = Depends(get_current_user)):
    pool = db.get_pool()
    with pool.connection() as conn:
        if not notebooks_repo.exists(conn, notebook_id, user_id=current_user.id):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notebook not found")
        return notes_repo.list_for_notebook(conn, notebook_id, user_id=current_user.id)


@router.post(
    "/notebooks/{notebook_id}/notes",
    response_model=Note,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf)],
)
def create_note(notebook_id: int, data: NoteCreate, current_user: User = Depends(get_current_user)):
    if not data.title.strip() or not data.content.strip():
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Title and content must not be empty.")
    pool = db.get_pool()
    with pool.connection() as conn:
        if not notebooks_repo.exists(conn, notebook_id, user_id=current_user.id):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notebook not found")
        note = notes_repo.create(
            conn,
            notebook_id=notebook_id,
            user_id=current_user.id,
            title=data.title,
            content=data.content,
        )
        conn.commit()
    return note


@router.delete("/notes/{note_id}", status_code=status.HTTP_200_OK, dependencies=[Depends(verify_csrf)])
def delete_note(note_id: int, current_user: User = Depends(get_current_user)):
    pool = db.get_pool()
    with pool.connection() as conn:
        deleted = notes_repo.delete(conn, note_id, user_id=current_user.id)
        if not deleted:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Note not found")
        conn.commit()
    return {"deleted": True, "note_id": note_id}
