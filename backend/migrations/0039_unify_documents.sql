-- Keep original revisions and provenance for recovery. Only posts accept new content writes.
ALTER TABLE library_documents RENAME TO retired_library_documents;
ALTER TABLE library_document_versions RENAME TO retired_library_document_versions;
CREATE TABLE post_document_aliases (
    document_id INTEGER PRIMARY KEY REFERENCES retired_library_documents(id),
    post_id INTEGER UNIQUE REFERENCES posts(id) ON DELETE SET NULL,
    working_copy_id INTEGER UNIQUE REFERENCES posts(id) ON DELETE SET NULL
);
