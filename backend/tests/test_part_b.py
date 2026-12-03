from __future__ import annotations

import uuid
from unittest.mock import AsyncMock, patch
import pytest
from fastapi.testclient import TestClient

from app.main import app
from app.models.chat import ChatMessage, ChatResponse
from app.models.rag import RAGResponse, SourceReference


@pytest.fixture
def client():
    return TestClient(app)


def _register_user(client: TestClient) -> dict:
    email = f"partb_{uuid.uuid4().hex[:8]}@example.com"
    res = client.post(
        "/auth/register",
        json={
            "full_name": "Part B Tester",
            "email": email,
            "password": "ValidPassword123",
            "confirm_password": "ValidPassword123",
        },
    )
    assert res.status_code == 201
    return res.json()


def _create_notebook(client: TestClient, csrf_token: str, name: str = "Part B Notebook") -> int:
    res = client.post(
        "/notebooks",
        json={"name": name},
        headers={"X-CSRF-Token": csrf_token},
    )
    assert res.status_code == 201
    return res.json()["id"]


def test_notes_crud_and_isolation(client: TestClient):
    auth1 = _register_user(client)
    nb_id = _create_notebook(client, auth1["csrf_token"])

    # Create note
    res = client.post(
        f"/notebooks/{nb_id}/notes",
        json={"title": "Key Finding", "content": "Qubits enable superposition."},
        headers={"X-CSRF-Token": auth1["csrf_token"]},
    )
    assert res.status_code == 201
    note = res.json()
    assert note["title"] == "Key Finding"
    assert note["notebook_id"] == nb_id

    # List notes
    list_res = client.get(f"/notebooks/{nb_id}/notes")
    assert list_res.status_code == 200
    assert len(list_res.json()) == 1

    # Another user cannot read or delete the note
    auth2 = _register_user(client)
    assert client.get(f"/notebooks/{nb_id}/notes").status_code == 404
    assert (
        client.delete(
            f"/notes/{note['id']}",
            headers={"X-CSRF-Token": auth2["csrf_token"]},
        ).status_code
        == 404
    )

    # Re-login as user1 and delete note
    login_res = client.post(
        "/auth/login",
        json={"email": auth1["user"]["email"], "password": "ValidPassword123"},
    )
    assert login_res.status_code == 200
    csrf1 = login_res.json()["csrf_token"]
    del_res = client.delete(f"/notes/{note['id']}", headers={"X-CSRF-Token": csrf1})
    assert del_res.status_code == 200
    assert client.get(f"/notebooks/{nb_id}/notes").json() == []


def test_chat_history_persists_and_clears(client: TestClient):
    auth = _register_user(client)
    csrf = auth["csrf_token"]
    nb_id = _create_notebook(client, csrf)

    fake_rag = RAGResponse(
        answer="Quantum computing uses qubits.",
        sources=[
            SourceReference(
                chunk_id=1,
                document_id=1,
                document_name="qc.txt",
                chunk_index=0,
                page_number=None,
                section=None,
                distance=0.12,
            )
        ],
        grounded=True,
        retrieved_count=1,
        notebook_id=nb_id,
        model="qwen3:1.7b",
    )

    with patch("app.services.rag.answer", new=AsyncMock(return_value=fake_rag)):
        res = client.post(
            "/chat/rag",
            json={"message": "What is quantum computing?", "notebook_id": nb_id},
            headers={"X-CSRF-Token": csrf},
        )
        assert res.status_code == 200

    history_res = client.get(f"/chat/notebooks/{nb_id}/messages")
    assert history_res.status_code == 200
    msgs = history_res.json()
    assert len(msgs) == 2
    assert msgs[0]["role"] == "user"
    assert msgs[0]["content"] == "What is quantum computing?"
    assert msgs[1]["role"] == "assistant"
    assert msgs[1]["content"] == "Quantum computing uses qubits."
    assert msgs[1]["grounded"] is True
    assert len(msgs[1]["sources"]) == 1

    clear_res = client.delete(
        f"/chat/notebooks/{nb_id}/messages",
        headers={"X-CSRF-Token": csrf},
    )
    assert clear_res.status_code == 200
    assert clear_res.json()["deleted"] == 2
    assert client.get(f"/chat/notebooks/{nb_id}/messages").json() == []


def test_summarize_endpoint_with_uploaded_document(client: TestClient):
    auth = _register_user(client)
    csrf = auth["csrf_token"]
    nb_id = _create_notebook(client, csrf)

    # Empty notebook returns 400
    empty_res = client.post(
        "/chat/summarize",
        json={"notebook_id": nb_id},
        headers={"X-CSRF-Token": csrf},
    )
    assert empty_res.status_code == 400

    # Upload a TXT document (mocking indexing so Ollama embed isn't required for this unit test)
    with patch("app.services.indexing.index_document", return_value=1):
        upload_res = client.post(
            f"/notebooks/{nb_id}/documents",
            files={"file": ("notes.txt", b"Alpha release is in Q1.\n\nBeta release is in Q2.", "text/plain")},
            headers={"X-CSRF-Token": csrf},
        )
        assert upload_res.status_code == 201
        doc_id = upload_res.json()["document"]["id"]

    fake_chat = ChatResponse(
        model="qwen3:1.7b",
        message=ChatMessage(role="assistant", content="Summary: Alpha in Q1, Beta in Q2."),
        response="Summary: Alpha in Q1, Beta in Q2.",
        done=True,
    )
    with patch("app.services.llm.chat", new=AsyncMock(return_value=fake_chat)):
        sum_res = client.post(
            "/chat/summarize",
            json={"notebook_id": nb_id, "document_ids": [doc_id]},
            headers={"X-CSRF-Token": csrf},
        )
        assert sum_res.status_code == 200
        body = sum_res.json()
        assert body["answer"] == "Summary: Alpha in Q1, Beta in Q2."
        assert body["grounded"] is True
        assert len(body["sources"]) >= 1
        assert body["sources"][0]["document_id"] == doc_id

    # Verify summary was persisted in chat history
    msgs = client.get(f"/chat/notebooks/{nb_id}/messages").json()
    assert len(msgs) == 2
    assert msgs[1]["content"] == "Summary: Alpha in Q1, Beta in Q2."
