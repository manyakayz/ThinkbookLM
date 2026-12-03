from __future__ import annotations
from datetime import datetime
from pydantic import BaseModel, Field


class NoteCreate(BaseModel):
    title: str = Field(..., min_length=1, max_length=200)
    content: str = Field(..., min_length=1, max_length=10000)


class Note(BaseModel):
    id: int
    notebook_id: int
    user_id: int
    title: str
    content: str
    created_at: datetime
    updated_at: datetime
