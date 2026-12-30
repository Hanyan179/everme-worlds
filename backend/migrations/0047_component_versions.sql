-- Private authoring history. Public post queries never join this table.
CREATE TABLE post_component_versions (
    post_id INTEGER PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE,
    versions TEXT NOT NULL
);
