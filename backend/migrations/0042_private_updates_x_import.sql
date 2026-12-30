-- Existing updates were public. New updates start in the owner's library.
ALTER TABLE thoughts ADD COLUMN status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published'));
UPDATE thoughts SET status='published';
CREATE INDEX idx_thoughts_status_date ON thoughts(status, created_at DESC, id DESC);
-- Keep source identities after an item is removed so a weekly run cannot recreate it.
CREATE TABLE x_imports (
    source_id TEXT PRIMARY KEY,
    kind TEXT NOT NULL CHECK(kind IN ('document','update')),
    item_id INTEGER NOT NULL,
    fingerprint BLOB NOT NULL,
    synced_revision INTEGER NOT NULL,
    UNIQUE(kind,item_id)
);
