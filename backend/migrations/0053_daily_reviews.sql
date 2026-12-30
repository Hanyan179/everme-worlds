-- Immutable private inbox history. No public content ID, publication state,
-- external URLs supplied by message bodies or triggers into the post index.
-- The greatest revision for a Beijing date is its only effective entry.
CREATE TABLE daily_review_versions (
  day TEXT NOT NULL CHECK(length(day)=10),
  revision INTEGER NOT NULL CHECK(revision>0),
  source_version INTEGER NOT NULL CHECK(source_version>0),
  source_id TEXT,
  source_digest BLOB NOT NULL CHECK(length(source_digest)=32),
  origin TEXT NOT NULL CHECK(origin IN ('paste','import','owner')),
  content TEXT NOT NULL CHECK(json_valid(content)),
  received_at INTEGER NOT NULL DEFAULT (unixepoch()),
  PRIMARY KEY(day,revision)
) WITHOUT ROWID;
CREATE UNIQUE INDEX daily_formal_version ON daily_review_versions(day,source_version) WHERE origin<>'owner';
