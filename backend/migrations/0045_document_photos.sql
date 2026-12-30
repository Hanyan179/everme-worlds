-- A derived index. Document bodies, attachment permissions and publication status remain authoritative.
CREATE TABLE document_photos (
 post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
 url TEXT NOT NULL, caption TEXT NOT NULL DEFAULT '', ordinal INTEGER NOT NULL,
 PRIMARY KEY(post_id,url)
);
CREATE INDEX document_photos_url ON document_photos(url);
CREATE TABLE document_photos_pending (post_id INTEGER PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE);
INSERT INTO document_photos_pending SELECT id FROM posts;
CREATE TRIGGER document_photos_insert AFTER INSERT ON posts BEGIN
 INSERT OR IGNORE INTO document_photos_pending VALUES (NEW.id);
END;
CREATE TRIGGER document_photos_update AFTER UPDATE OF content,source_language,content_en,title_en,content_zh_cn,title_zh_cn,content_zh_tw,title_zh_tw,content_ja,title_ja,content_ko,title_ko ON posts BEGIN
 INSERT OR IGNORE INTO document_photos_pending VALUES (NEW.id);
END;
