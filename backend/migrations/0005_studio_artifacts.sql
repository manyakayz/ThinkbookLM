-- Milestone 5: Studio Artifacts persistence.
--
-- Do NOT wrap in BEGIN/COMMIT -- scripts/migrate.py applies each file inside
-- its own transaction.

CREATE TABLE studio_artifacts (
    id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    notebook_id INTEGER NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    tool_id     TEXT NOT NULL CHECK (tool_id IN ('slides', 'mindmap', 'reports', 'flashcards', 'quiz', 'infographic', 'datatable')),
    title       TEXT NOT NULL,
    content     TEXT NOT NULL,
    model       TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_studio_artifacts_notebook_user ON studio_artifacts(notebook_id, user_id, created_at DESC);
