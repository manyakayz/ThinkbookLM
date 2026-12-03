-- Milestone 4: Persistent Chat History & Notebook Notes.
--
-- Do NOT wrap in BEGIN/COMMIT -- scripts/migrate.py applies each file inside
-- its own transaction.

CREATE TABLE chat_messages (
    id              INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    notebook_id     INTEGER NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
    user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    role            TEXT NOT NULL CHECK (role IN ('user', 'assistant')),
    content         TEXT NOT NULL,
    sources         JSONB NOT NULL DEFAULT '[]'::jsonb,
    grounded        BOOLEAN NOT NULL DEFAULT FALSE,
    retrieved_count INTEGER NOT NULL DEFAULT 0,
    model           TEXT,
    created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_chat_messages_notebook_user ON chat_messages(notebook_id, user_id, created_at);

CREATE TABLE notes (
    id          INTEGER GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    notebook_id INTEGER NOT NULL REFERENCES notebooks(id) ON DELETE CASCADE,
    user_id     INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    title       TEXT NOT NULL CHECK (btrim(title) <> ''),
    content     TEXT NOT NULL CHECK (btrim(content) <> ''),
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX idx_notes_notebook_user ON notes(notebook_id, user_id, created_at DESC);
