-- 文章網址改用英文 slug（純文字網址，辨識度高）。
-- `slug` 是 UNIQUE：路由與 canonical 都用它；舊的 /blog/<id> 仍可進站，由前端 301 導到 slug 網址。
ALTER TABLE posts ADD COLUMN slug TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_posts_slug ON posts(slug) WHERE slug IS NOT NULL;

-- 改過的舊 slug 留一份，讓舊網址永遠不會斷（寫入時自動記錄，見 admin handler）。
CREATE TABLE IF NOT EXISTS post_slug_history (
  old_slug TEXT PRIMARY KEY,
  post_id INTEGER NOT NULL,
  created_at DATETIME DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE
);
