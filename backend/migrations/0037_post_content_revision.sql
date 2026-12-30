-- Reader traffic must not invalidate an editor's snapshot.
ALTER TABLE posts ADD COLUMN content_revision INTEGER NOT NULL DEFAULT 1;
CREATE TRIGGER posts_content_revision
AFTER UPDATE OF title, content, excerpt, status, slug, updated_at ON posts
BEGIN
    UPDATE posts SET content_revision = OLD.content_revision + 1 WHERE id = NEW.id;
END;
