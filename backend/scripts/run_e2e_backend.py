"""
Start the backend for Playwright E2E runs against an ISOLATED environment.

Used by frontend/playwright.config.js. Guarantees the E2E run never touches
development data:
  * PostgreSQL: the dedicated *_test database (TEST_POSTGRES_DSN), validated by
    scripts/test_db.py (refuses the dev DB), created + migrated if needed.
  * ChromaDB: a fresh temporary directory (never ./data/chroma).
  * Uploaded files: a fresh temporary directory (never ./data/documents).
  * Ollama: E2E_OLLAMA_BASE_URL (default: the fake Ollama on :11435).

Run (from backend/):  python -m scripts.run_e2e_backend [--port 8100]
"""
from __future__ import annotations

import argparse
import os
import tempfile

from scripts import test_db


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--port", type=int, default=8100)
    args = ap.parse_args()

    dev_dsn = test_db.current_dev_dsn()
    test_db.prepare_test_database(dev_dsn)  # validates + creates + migrates *_test only

    os.environ["CHROMA_PERSIST_DIR"] = tempfile.mkdtemp(prefix="thinkbook_e2e_chroma_")
    os.environ["DOCUMENT_STORAGE_DIR"] = tempfile.mkdtemp(prefix="thinkbook_e2e_docs_")
    os.environ["OLLAMA_BASE_URL"] = os.environ.get("E2E_OLLAMA_BASE_URL", "http://127.0.0.1:11435")
    os.environ["CORS_ORIGINS"] = "http://localhost:5174,http://127.0.0.1:5174"
    os.environ["APP_ENV"] = "test"

    from app.config import get_settings

    get_settings.cache_clear()
    import uvicorn

    uvicorn.run("app.main:app", host="127.0.0.1", port=args.port, log_level="warning")


if __name__ == "__main__":
    main()
