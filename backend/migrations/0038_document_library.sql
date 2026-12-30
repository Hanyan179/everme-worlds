CREATE TABLE library_documents (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    source TEXT NOT NULL,
    source_ref TEXT NOT NULL DEFAULT '',
    source_key TEXT UNIQUE,
    revision INTEGER NOT NULL DEFAULT 1,
    published_revision INTEGER,
    archived INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE library_document_versions (
    document_id INTEGER NOT NULL REFERENCES library_documents(id) ON DELETE CASCADE,
    revision INTEGER NOT NULL,
    title TEXT NOT NULL,
    kind TEXT NOT NULL,
    topic TEXT NOT NULL,
    project_id TEXT NOT NULL DEFAULT '',
    visibility TEXT NOT NULL,
    body TEXT NOT NULL,
    action TEXT NOT NULL,
    saved_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')),
    PRIMARY KEY (document_id, revision)
);
