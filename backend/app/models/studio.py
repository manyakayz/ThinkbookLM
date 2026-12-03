from __future__ import annotations
from datetime import datetime
from typing import Optional
from pydantic import BaseModel, Field


class StudioGenerateRequest(BaseModel):
    document_ids: list[int] = Field(default_factory=list)
    temperature: float = Field(default=0.3, ge=0.0, le=1.0)


class StudioArtifact(BaseModel):
    id: int
    notebook_id: int
    user_id: int
    tool_id: str
    title: str
    content: str
    model: Optional[str] = None
    created_at: datetime
