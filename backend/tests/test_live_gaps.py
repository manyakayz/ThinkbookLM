from __future__ import annotations

import uuid
import pytest
from fastapi.testclient import TestClient

from app.main import app


@pytest.fixture
def client():
    return TestClient(app)


def _register_and_create_notebook(client: TestClient) -> tuple[str, int]:
    email = f"livegap_{uuid.uuid4().hex[:8]}@example.com"
    res = client.post(
        "/auth/register",
        json={
            "full_name": "Live Gap Tester",
            "email": email,
            "password": "ValidPassword123",
            "confirm_password": "ValidPassword123",
        },
    )
    assert res.status_code == 201
    csrf = res.json()["csrf_token"]
    nb_res = client.post(
        "/notebooks",
        json={"name": "Live Integration Notebook"},
        headers={"X-CSRF-Token": csrf},
    )
    assert nb_res.status_code == 201
    return csrf, nb_res.json()["id"]


def test_real_ollama_summarize_and_studio_tools(client: TestClient):
    """Verify real Ollama Qwen3 1.7B generation for /chat/summarize and 2 Studio tools (flashcards, quiz)."""
    csrf, nb_id = _register_and_create_notebook(client)

    sample_text = (
        b"Photosynthesis is the biological process by which green plants convert sunlight, "
        b"water, and carbon dioxide into glucose and oxygen. Chlorophyll absorbs light energy "
        b"in the chloroplasts. Cellular respiration later breaks down glucose to release ATP."
    )
    upload_res = client.post(
        f"/notebooks/{nb_id}/documents",
        files={"file": ("biology_notes.txt", sample_text, "text/plain")},
        headers={"X-CSRF-Token": csrf},
    )
    assert upload_res.status_code == 201
    doc = upload_res.json()["document"]
    assert doc["processing_status"] == "completed"
    assert doc["indexing_status"] == "indexed"

    # 1. Real Ollama Summarization
    sum_res = client.post(
        "/chat/summarize",
        json={"notebook_id": nb_id, "document_ids": [doc["id"]]},
        headers={"X-CSRF-Token": csrf},
    )
    assert sum_res.status_code == 200
    sum_body = sum_res.json()
    assert len(sum_body["answer"].strip()) > 20
    assert sum_body["grounded"] is True
    assert len(sum_body["sources"]) >= 1

    # 2. Real Ollama Studio Tool: Flashcards
    fc_res = client.post(
        f"/notebooks/{nb_id}/studio/flashcards",
        json={"document_ids": [doc["id"]]},
        headers={"X-CSRF-Token": csrf},
    )
    assert fc_res.status_code == 201
    fc_body = fc_res.json()
    assert fc_body["tool_id"] == "flashcards"
    assert len(fc_body["content"].strip()) > 20

    # 3. Real Ollama Studio Tool: Quiz
    quiz_res = client.post(
        f"/notebooks/{nb_id}/studio/quiz",
        json={"document_ids": [doc["id"]]},
        headers={"X-CSRF-Token": csrf},
    )
    assert quiz_res.status_code == 201
    quiz_body = quiz_res.json()
    assert quiz_body["tool_id"] == "quiz"
    assert len(quiz_body["content"].strip()) > 20

    # 4. Remaining 5 Studio Tools with real Ollama generation
    for tool_id in ("slides", "mindmap", "reports", "infographic", "datatable"):
        tool_res = client.post(
            f"/notebooks/{nb_id}/studio/{tool_id}",
            json={"document_ids": [doc["id"]]},
            headers={"X-CSRF-Token": csrf},
        )
        assert tool_res.status_code == 201, f"{tool_id} failed: {tool_res.text}"
        tool_body = tool_res.json()
        assert tool_body["tool_id"] == tool_id
        assert len(tool_body["content"].strip()) > 20


def test_real_wikipedia_fast_research_end_to_end(client: TestClient):
    """Verify real topic-based Wikipedia Fast Research + ingestion + RAG retrieval."""
    csrf, nb_id = _register_and_create_notebook(client)

    res = client.post(
        f"/notebooks/{nb_id}/sources/web",
        json={"query_or_url": "Photosynthesis", "mode": "research"},
        headers={"X-CSRF-Token": csrf},
    )
    assert res.status_code == 201
    body = res.json()
    doc = body["document"]
    assert "web_Photosynthesis" in doc["original_filename"]
    assert doc["processing_status"] == "completed"
    assert doc["indexing_status"] == "indexed"
    assert body["chunk_count"] >= 1

    rag_res = client.post(
        "/chat/rag",
        json={"message": "What is photosynthesis?", "notebook_id": nb_id, "document_ids": [doc["id"]]},
        headers={"X-CSRF-Token": csrf},
    )
    assert rag_res.status_code == 200
    rag_body = rag_res.json()
    assert rag_body["grounded"] is True
    assert len(rag_body["sources"]) >= 1
    assert len(rag_body["answer"].strip()) > 20


def test_real_external_url_fetch_and_ingestion(client: TestClient):
    """Verify real external URL fetching (https://example.com) + extraction + chunking + ChromaDB indexing."""
    csrf, nb_id = _register_and_create_notebook(client)

    res = client.post(
        f"/notebooks/{nb_id}/sources/web",
        json={"query_or_url": "https://example.com", "mode": "web"},
        headers={"X-CSRF-Token": csrf},
    )
    assert res.status_code == 201
    body = res.json()
    doc = body["document"]
    assert "example.com" in doc["original_filename"]
    assert doc["processing_status"] == "completed"
    assert doc["indexing_status"] == "indexed"
    assert body["chunk_count"] >= 1
