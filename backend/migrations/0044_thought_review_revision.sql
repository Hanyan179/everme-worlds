-- A selection refers to the draft the owner reviewed, including its publication history.
ALTER TABLE thoughts ADD COLUMN review_revision INTEGER NOT NULL DEFAULT 1;
CREATE TRIGGER thoughts_review_revision
AFTER UPDATE OF content, ref_type, ref_url, ref_json, content_origin, verb, category_id, status, created_at ON thoughts
BEGIN
    UPDATE thoughts SET review_revision = review_revision + 1 WHERE id = NEW.id;
END;
CREATE TRIGGER thought_tags_review_added AFTER INSERT ON thought_tags
BEGIN
    UPDATE thoughts SET review_revision = review_revision + 1 WHERE id = NEW.thought_id;
END;
CREATE TRIGGER thought_tags_review_removed AFTER DELETE ON thought_tags
BEGIN
    UPDATE thoughts SET review_revision = review_revision + 1 WHERE id = OLD.thought_id;
END;

-- The editor checks only its recent media candidates, independently of the page of updates.
CREATE INDEX idx_thoughts_media_ref_key ON thoughts(json_extract(ref_json, '$.key'))
WHERE ref_type = 'media' AND json_valid(ref_json);
