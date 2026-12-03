from __future__ import annotations

import uuid
from unittest.mock import AsyncMock, patch
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models.chat import ChatMessage, ChatResponse


@pytest.fixture
def client():
    return TestClient(app)


def _register_user(client: TestClient) -> dict:
    email = f"partd_{uuid.uuid4().hex[:8]}@example.com"
    res = client.post(
        "/auth/register",
        json={
            "full_name": "Part D Tester",
            "email": email,
            "password": "ValidPassword123",
            "confirm_password": "ValidPassword123",
        },
    )
    assert res.status_code == 201
    return res.json()


def _create_notebook(client: TestClient, csrf_token: str, name: str = "Part D Notebook") -> int:
    res = client.post(
        "/notebooks",
        json={"name": name},
        headers={"X-CSRF-Token": csrf_token},
    )
    assert res.status_code == 201
    return res.json()["id"]


def test_studio_artifact_lifecycle_and_isolation(client: TestClient):
    auth1 = _register_user(client)
    csrf1 = auth1["csrf_token"]
    nb_id = _create_notebook(client, csrf1)

    # Reject invalid tool (e.g. removed audio/video)
    bad_tool = client.post(
        f"/notebooks/{nb_id}/studio/audio",
        json={},
        headers={"X-CSRF-Token": csrf1},
    )
    assert bad_tool.status_code == 400

    # Upload a TXT document
    with patch("app.services.indexing.index_document", return_value=1):
        upload_res = client.post(
            f"/notebooks/{nb_id}/documents",
            files={"file": ("study.txt", b"Photosynthesis converts light energy into chemical energy.", "text/plain")},
            headers={"X-CSRF-Token": csrf1},
        )
        assert upload_res.status_code == 201

    fake_chat = ChatResponse(
        model="qwen3:1.7b",
        message=ChatMessage(role="assistant", content="Card 1:\nQ: What is photosynthesis?\nA: Light to chemical energy."),
        response="Card 1:\nQ: What is photosynthesis?\nA: Light to chemical energy.",
        done=True,
    )
    with patch("app.services.llm.chat", new=AsyncMock(return_value=fake_chat)):
        gen_res = client.post(
            f"/notebooks/{nb_id}/studio/flashcards",
            json={},
            headers={"X-CSRF-Token": csrf1},
        )
        assert gen_res.status_code == 201
        art = gen_res.json()
        assert art["tool_id"] == "flashcards"
        assert art["title"] == "Flashcards"
        assert "photosynthesis" in art["content"].lower()

    # List studio artifacts
    list_res = client.get(f"/notebooks/{nb_id}/studio")
    assert list_res.status_code == 200
    assert len(list_res.json()) == 1

    # Cross-user isolation
    auth2 = _register_user(client)
    assert client.get(f"/notebooks/{nb_id}/studio").status_code == 404
    assert (
        client.delete(
            f"/studio/{art['id']}",
            headers={"X-CSRF-Token": auth2["csrf_token"]},
        ).status_code
        == 404
    )

    # Re-login user1 and delete artifact
    login1 = client.post("/auth/login", json={"email": auth1["user"]["email"], "password": "ValidPassword123"})
    csrf1_new = login1.json()["csrf_token"]
    del_res = client.delete(f"/studio/{art['id']}", headers={"X-CSRF-Token": csrf1_new})
    assert del_res.status_code == 200
    assert client.get(f"/notebooks/{nb_id}/studio").json() == []


def test_web_source_ingestion(client: TestClient):
    auth = _register_user(client)
    csrf = auth["csrf_token"]
    nb_id = _create_notebook(client, csrf)

    with (
        patch(
            "app.services.web_source.fetch_web_source",
            new=AsyncMock(return_value=("web_quantum.txt", b"Quantum mechanics studies matter at atomic scales.")),
        ),
        patch("app.services.indexing.index_document", return_value=1),
    ):
        res = client.post(
            f"/notebooks/{nb_id}/sources/web",
            json={"query_or_url": "quantum mechanics", "mode": "research"},
            headers={"X-CSRF-Token": csrf},
        )
        assert res.status_code == 201
        body = res.json()
        assert body["document"]["original_filename"] == "web_quantum.txt"
        assert body["document"]["processing_status"] == "completed"
        assert body["chunk_count"] >= 1
