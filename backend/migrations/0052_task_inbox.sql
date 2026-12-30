-- Only owner-enrolled public keys can deliver a result. A revoked key stays
-- reserved so it cannot be paired again or resurrect old signed requests.
CREATE TABLE task_sources (
  id TEXT PRIMARY KEY NOT NULL,
  endpoint_id TEXT NOT NULL UNIQUE,
  public_key BLOB NOT NULL UNIQUE CHECK(length(public_key) = 32),
  name TEXT NOT NULL,
  include_success INTEGER NOT NULL CHECK(include_success IN (0,1)),
  revision INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL DEFAULT (unixepoch()),
  revoked_at INTEGER
);
CREATE UNIQUE INDEX task_source_active_name ON task_sources(name COLLATE NOCASE) WHERE revoked_at IS NULL;

-- A suppressed success retains just a receipt for deduplication and rate limits.
-- It never becomes an inbox item, even if the preference later changes.
CREATE TABLE task_deliveries (
  id INTEGER PRIMARY KEY,
  source_id TEXT NOT NULL REFERENCES task_sources(id),
  event_id TEXT NOT NULL,
  digest BLOB NOT NULL CHECK(length(digest) = 32),
  outcome TEXT NOT NULL CHECK(outcome IN ('attention','failure','success')),
  title TEXT,
  message TEXT,
  received_at INTEGER NOT NULL DEFAULT (unixepoch()),
  read_at INTEGER,
  revision INTEGER NOT NULL DEFAULT 1,
  CHECK((title IS NOT NULL AND message IS NOT NULL) OR
        (outcome = 'success' AND title IS NULL AND message IS NULL AND read_at IS NULL)),
  UNIQUE(source_id,event_id)
);
CREATE INDEX task_source_recent ON task_deliveries(source_id,received_at);
CREATE INDEX task_inbox ON task_deliveries(id DESC) WHERE title IS NOT NULL;
CREATE INDEX task_inbox_unread ON task_deliveries(id DESC) WHERE title IS NOT NULL AND read_at IS NULL;
