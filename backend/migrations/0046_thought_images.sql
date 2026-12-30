CREATE TABLE thought_images (
    thought_id INTEGER NOT NULL REFERENCES thoughts(id) ON DELETE CASCADE,
    ordinal INTEGER NOT NULL CHECK(ordinal BETWEEN 0 AND 3),
    url TEXT NOT NULL,
    alt TEXT NOT NULL DEFAULT '',
    width INTEGER,
    height INTEGER,
    PRIMARY KEY(thought_id, ordinal),
    UNIQUE(thought_id, url)
);
CREATE INDEX thought_images_by_url ON thought_images(url, thought_id);
CREATE TRIGGER thought_image_review_added AFTER INSERT ON thought_images
BEGIN UPDATE thoughts SET review_revision=review_revision+1 WHERE id=NEW.thought_id; END;
CREATE TRIGGER thought_image_review_removed AFTER DELETE ON thought_images
BEGIN UPDATE thoughts SET review_revision=review_revision+1 WHERE id=OLD.thought_id; END;
