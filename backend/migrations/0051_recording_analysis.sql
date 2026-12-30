-- No implicit backfill or voice enrolment. Queue only newly submitted data or
-- an explicit owner request. The job token fences late results after a retry.
CREATE TABLE recording_jobs(
  recording_id INTEGER PRIMARY KEY REFERENCES recordings(id) ON DELETE CASCADE,
  state TEXT NOT NULL CHECK(state IN ('waiting','processing','done','failed','cancelled')),
  attempts INTEGER NOT NULL DEFAULT 0,
  ready_at INTEGER NOT NULL DEFAULT 0,
  lease TEXT,
  result TEXT CHECK (result IS NULL OR json_valid(result)),
  owner_number INTEGER,
  error TEXT,
  updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX recording_ready ON recording_jobs(state,ready_at);
CREATE TABLE recording_auto_tags(
  recording_id INTEGER NOT NULL REFERENCES recordings(id) ON DELETE CASCADE,
  tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  excluded INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY(recording_id,tag_id)
);
-- A single owner. Keep a generation even after revocation so stale requests
-- cannot enroll again or match against a previously deleted reference.
CREATE TABLE recording_owner_voice(
  singleton INTEGER PRIMARY KEY CHECK(singleton=1), revision INTEGER NOT NULL,
  encrypted TEXT, registered_at TEXT
);
INSERT INTO recording_owner_voice(singleton,revision) VALUES(1,0);

CREATE TRIGGER recording_job_trashed AFTER UPDATE OF trashed_at ON resource_meta
WHEN NEW.key GLOB 'recording:*' AND NEW.trashed_at IS NOT NULL
BEGIN
  UPDATE recording_jobs SET state='cancelled',lease=NULL,error=NULL,updated_at=CURRENT_TIMESTAMP
  WHERE recording_id=cast(substr(NEW.key,11) as integer) AND state IN ('processing','waiting','failed');
END;
