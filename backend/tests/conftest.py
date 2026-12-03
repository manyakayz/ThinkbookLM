"""
Shared pytest fixtures for ThinkBook LM tests.
"""
from __future__ import annotations

import math
import os
from unittest.mock import MagicMock

import pytest


@pytest.fixture(scope="session", autouse=True)
def isolate_pytest_chroma_dir(tmp_path_factory):
    """Isolate all pytest ChromaDB reads/writes from the live ./data/chroma directory."""
    from app.config import get_settings
    import app.services.vector_store as vs

    chroma_dir = str(tmp_path_factory.mktemp("pytest_chroma"))
    prev_val = os.environ.get("CHROMA_PERSIST_DIR")
    os.environ["CHROMA_PERSIST_DIR"] = chroma_dir
    get_settings.cache_clear()
    vs._client = None

    yield chroma_dir

    vs._client = None
    if prev_val is None:
        os.environ.pop("CHROMA_PERSIST_DIR", None)
    else:
        os.environ["CHROMA_PERSIST_DIR"] = prev_val
    get_settings.cache_clear()


# ---------------------------------------------------------------------------
# ChromaDB fixtures
# ---------------------------------------------------------------------------

@pytest.fixture()
def chroma_tmp_dir(tmp_path):
    """Return a temporary directory path suitable for a ChromaDB PersistentClient."""
    return str(tmp_path / "chroma")


@pytest.fixture()
def fresh_chroma_collection(chroma_tmp_dir):
    """Create an isolated ChromaDB collection for each test."""
    import chromadb
    client = chromadb.PersistentClient(path=chroma_tmp_dir)
    col = client.get_or_create_collection(
        name="test_chunks",
        metadata={"hnsw:space": "cosine"},
    )
    return col


# ---------------------------------------------------------------------------
# Fake embedding helpers
# ---------------------------------------------------------------------------

FAKE_DIM = 8  # tiny dimension; just needs to be consistent


def make_fake_embedding(seed: int = 0) -> list[float]:
    """Return a deterministic unit-ish float vector of FAKE_DIM dimensions."""
    base = [float(seed + i + 1) for i in range(FAKE_DIM)]
    norm = math.sqrt(sum(x ** 2 for x in base)) or 1.0
    return [x / norm for x in base]


def make_fake_embeddings(n: int) -> list[list[float]]:
    return [make_fake_embedding(i) for i in range(n)]
