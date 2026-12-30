CREATE TABLE manuscript_images (
    id TEXT PRIMARY KEY,
    uploader INTEGER,
    mime TEXT NOT NULL,
    image BLOB NOT NULL,
    created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE manuscript_image_uses (
    post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    image_id TEXT NOT NULL REFERENCES manuscript_images(id) ON DELETE CASCADE,
    PRIMARY KEY (post_id, image_id)
);
CREATE INDEX manuscript_images_by_use ON manuscript_image_uses(image_id, post_id);
