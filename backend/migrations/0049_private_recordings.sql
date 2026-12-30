-- The connector owns the original, the owner owns the annotations. Only the
-- owner catalogue joins these tables. No public resource or upload URL exists.
CREATE TABLE recordings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scope TEXT NOT NULL,
    external_id TEXT NOT NULL,
    source_version INTEGER NOT NULL CHECK (source_version > 0),
    source_title TEXT NOT NULL,
    recorded_at TEXT,
    transcript_version INTEGER,
    custom_title TEXT,
    notes TEXT NOT NULL DEFAULT '',
    revision INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (scope, external_id)
);

-- Keep original bytes off the public upload tree. A SQLite snapshot captures
-- audio, text, identity and receipt atomically. Listing never reads the blob.
CREATE TABLE recording_audio (
    recording_id INTEGER PRIMARY KEY REFERENCES recordings(id) ON DELETE CASCADE,
    sha256 TEXT NOT NULL CHECK (length(sha256)=64),
    mime TEXT NOT NULL,
    data BLOB NOT NULL CHECK (length(data) BETWEEN 1 AND 52428800)
);
CREATE INDEX recording_audio_digest ON recording_audio(sha256);
CREATE TABLE recording_transcripts (
    recording_id INTEGER NOT NULL REFERENCES recordings(id) ON DELETE CASCADE,
    source_version INTEGER NOT NULL,
    body TEXT NOT NULL,
    PRIMARY KEY (recording_id,source_version)
);

CREATE VIEW owner_resource_catalog AS
SELECT * FROM resource_catalog
UNION ALL
SELECT 'recording:'||r.id, 'recording', cast(r.id AS TEXT),
       coalesce(r.custom_title,r.source_title), substr(r.notes,1,300), '',
       CASE WHEN m.trashed_at IS NULL THEN 'draft' ELSE 'trashed' END,
       r.revision,r.updated_at,0,c.name,
       (SELECT json_group_array(g.name ORDER BY g.name) FROM resource_tags t JOIN tags g ON g.id=t.tag_id
          WHERE t.key='recording:'||r.id),
       r.source_title||' '||r.notes||' '||coalesce(r.recorded_at,'')||' '||coalesce(b.body,'')
FROM recordings r
LEFT JOIN recording_transcripts b ON b.recording_id=r.id AND b.source_version=r.transcript_version
LEFT JOIN resource_meta m ON m.key='recording:'||r.id
LEFT JOIN categories c ON c.id=m.category_id;
