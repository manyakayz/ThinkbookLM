from __future__ import annotations
from fastapi import APIRouter, Depends, HTTPException, status

from app.api.deps import get_current_user, verify_csrf
from app.models.studio import StudioArtifact, StudioGenerateRequest
from app.models.user import User
from app.repositories import notebooks as notebooks_repo
from app.repositories import studio as studio_repo
from app.services import db, llm, studio as studio_service

router = APIRouter(tags=["studio"])


@router.get("/notebooks/{notebook_id}/studio", response_model=list[StudioArtifact])
def list_studio_artifacts(notebook_id: int, current_user: User = Depends(get_current_user)):
    pool = db.get_pool()
    with pool.connection() as conn:
        if not notebooks_repo.exists(conn, notebook_id, user_id=current_user.id):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notebook not found")
        return studio_repo.list_for_notebook(conn, notebook_id, user_id=current_user.id)


@router.post(
    "/notebooks/{notebook_id}/studio/{tool_id}",
    response_model=StudioArtifact,
    status_code=status.HTTP_201_CREATED,
    dependencies=[Depends(verify_csrf)],
)
async def generate_studio_artifact(
    notebook_id: int,
    tool_id: str,
    request: StudioGenerateRequest,
    current_user: User = Depends(get_current_user),
):
    pool = db.get_pool()
    with pool.connection() as conn:
        if not notebooks_repo.exists(conn, notebook_id, user_id=current_user.id):
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Notebook not found")

    try:
        return await studio_service.generate_artifact(
            notebook_id=notebook_id,
            user_id=current_user.id,
            tool_id=tool_id,
            document_ids=request.document_ids,
            temperature=request.temperature,
        )
    except studio_service.StudioError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except llm.OllamaUnavailable as exc:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=f"Ollama is not available: {exc}. Start Ollama with `ollama serve`.",
        ) from exc
    except llm.LLMModelNotFound as exc:
        raise HTTPException(status_code=status.HTTP_503_SERVICE_UNAVAILABLE, detail=str(exc)) from exc
    except llm.LLMGenerationError as exc:
        raise HTTPException(status_code=status.HTTP_502_BAD_GATEWAY, detail=f"LLM generation failed: {exc}") from exc


@router.delete("/studio/{artifact_id}", status_code=status.HTTP_200_OK, dependencies=[Depends(verify_csrf)])
def delete_studio_artifact(artifact_id: int, current_user: User = Depends(get_current_user)):
    pool = db.get_pool()
    with pool.connection() as conn:
        deleted = studio_repo.delete(conn, artifact_id, user_id=current_user.id)
        if not deleted:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Studio artifact not found")
        conn.commit()
    return {"deleted": True, "artifact_id": artifact_id}
