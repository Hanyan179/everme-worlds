-- 由 backend/tests/schema.rs 產生，不要手改。
-- 要更新：UPDATE_SCHEMA_SNAPSHOT=1 cargo test --test schema
-- 這份快照的用途是「schema 變了就要有人明說」——後端沒有編譯期 SQL 檢查，
-- 欄位靜悄悄改名的話只有線上會知道。

index daily_formal_version
  CREATE UNIQUE INDEX daily_formal_version ON daily_review_versions(day,source_version) WHERE origin<>'owner'

index document_links_target
  CREATE INDEX document_links_target ON resource_document_links(target)

index document_photos_url
  CREATE INDEX document_photos_url ON document_photos(url)

index idx_anime_history_sn
  CREATE INDEX idx_anime_history_sn ON anime_history(anime_sn)

index idx_anime_history_video
  CREATE INDEX idx_anime_history_video ON anime_history(video_sn)

index idx_anime_history_watched
  CREATE INDEX idx_anime_history_watched ON anime_history(last_watched_at DESC)

index idx_books_reading_status
  CREATE INDEX idx_books_reading_status ON books(reading_status)

index idx_categories_parent
  CREATE INDEX idx_categories_parent ON categories(parent_id)

index idx_collection_type
  CREATE INDEX idx_collection_type ON collection_items(collection_type)

index idx_comments_page
  CREATE INDEX idx_comments_page ON comments(page, status)

index idx_comments_post_status
  CREATE INDEX idx_comments_post_status ON comments(post_id, status)

index idx_comments_thought
  CREATE INDEX idx_comments_thought ON comments(thought_id, status)

index idx_film_history_tmdb
  CREATE INDEX idx_film_history_tmdb ON film_history(tmdb_id)

index idx_film_history_uniq
  CREATE UNIQUE INDEX idx_film_history_uniq ON film_history (title, COALESCE(watched_date, ''))

index idx_friend_links_status
  CREATE INDEX idx_friend_links_status ON friend_links (status, sort_order)

index idx_newsletter_status
  CREATE INDEX idx_newsletter_status ON newsletter_subscribers(status)

index idx_newsletter_token
  CREATE UNIQUE INDEX idx_newsletter_token ON newsletter_subscribers(unsubscribe_token)

index idx_oauth_provider
  CREATE INDEX idx_oauth_provider ON oauth_users(provider, provider_id)

index idx_post_tags_post
  CREATE INDEX idx_post_tags_post ON post_tags(post_id)

index idx_post_tags_tag
  CREATE INDEX idx_post_tags_tag ON post_tags(tag_id)

index idx_posts_category
  CREATE INDEX idx_posts_category ON posts(category)

index idx_posts_slug
  CREATE UNIQUE INDEX idx_posts_slug ON posts(slug) WHERE slug IS NOT NULL

index idx_posts_status_created
  CREATE INDEX idx_posts_status_created ON posts(status, created_at DESC)

index idx_posts_status_publish_at
  CREATE INDEX idx_posts_status_publish_at ON posts (status, publish_at)

index idx_reaction_events_created
  CREATE INDEX idx_reaction_events_created ON reaction_events(created_at)

index idx_thought_tags_tag
  CREATE INDEX idx_thought_tags_tag ON thought_tags(tag_id)

index idx_thoughts_category
  CREATE INDEX idx_thoughts_category ON thoughts(category_id)

index idx_thoughts_created
  CREATE INDEX idx_thoughts_created ON thoughts(created_at DESC)

index idx_thoughts_media_ref_key
  CREATE INDEX idx_thoughts_media_ref_key ON thoughts(json_extract(ref_json, '$.key')) WHERE ref_type = 'media' AND json_valid(ref_json)

index idx_thoughts_status_date
  CREATE INDEX idx_thoughts_status_date ON thoughts(status, created_at DESC, id DESC)

index idx_tv_history_series
  CREATE INDEX idx_tv_history_series ON tv_history(series_name)

index idx_tv_history_uniq
  CREATE UNIQUE INDEX idx_tv_history_uniq ON tv_history (series_name, COALESCE(episode_label, ''), COALESCE(watched_date, ''))

index idx_web_vitals_metric_created
  CREATE INDEX idx_web_vitals_metric_created ON web_vitals(metric, created_at)

index idx_web_vitals_target
  CREATE INDEX idx_web_vitals_target ON web_vitals(metric, created_at) WHERE target IS NOT NULL

index manuscript_images_by_use
  CREATE INDEX manuscript_images_by_use ON manuscript_image_uses(image_id, post_id)

index recording_audio_digest
  CREATE INDEX recording_audio_digest ON recording_audio(sha256)

index recording_ready
  CREATE INDEX recording_ready ON recording_jobs(state,ready_at)

index resource_tags_by_tag
  CREATE INDEX resource_tags_by_tag ON resource_tags(tag_id)

index task_inbox
  CREATE INDEX task_inbox ON task_deliveries(id DESC) WHERE title IS NOT NULL

index task_inbox_unread
  CREATE INDEX task_inbox_unread ON task_deliveries(id DESC) WHERE title IS NOT NULL AND read_at IS NULL

index task_source_active_name
  CREATE UNIQUE INDEX task_source_active_name ON task_sources(name COLLATE NOCASE) WHERE revoked_at IS NULL

index task_source_recent
  CREATE INDEX task_source_recent ON task_deliveries(source_id,received_at)

index thought_images_by_url
  CREATE INDEX thought_images_by_url ON thought_images(url, thought_id)

table anime_history
  CREATE TABLE anime_history ( anime_sn INTEGER NOT NULL, video_sn INTEGER NOT NULL, title TEXT, cover_url TEXT, episode TEXT, last_watched_at DATETIME DEFAULT CURRENT_TIMESTAMP, synced_at DATETIME DEFAULT CURRENT_TIMESTAMP, tmdb_id INTEGER, PRIMARY KEY (anime_sn, video_sn) )

table books
  CREATE TABLE books ( id INTEGER PRIMARY KEY AUTOINCREMENT, isbn TEXT, title TEXT NOT NULL, authors TEXT, publisher TEXT, published_date TEXT, description TEXT, cover_url TEXT, page_count INTEGER, language TEXT, categories TEXT, reading_status TEXT DEFAULT 'to-read', rating REAL, personal_notes TEXT, date_added DATETIME DEFAULT CURRENT_TIMESTAMP, date_updated DATETIME DEFAULT CURRENT_TIMESTAMP, date_started DATETIME, date_finished DATETIME )

table categories
  CREATE TABLE categories ( id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL, slug TEXT UNIQUE NOT NULL, description TEXT, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP, short_description TEXT DEFAULT '' , name_en TEXT, name_ja TEXT, name_ko TEXT, name_zh_cn TEXT, description_en TEXT, description_ja TEXT, description_ko TEXT, description_zh_cn TEXT, short_description_en TEXT, short_description_ja TEXT, short_description_ko TEXT, short_description_zh_cn TEXT, name_zh_tw TEXT, description_zh_tw TEXT, short_description_zh_tw TEXT, parent_id INTEGER REFERENCES categories(id) ON DELETE RESTRICT)

table collection_hidden
  CREATE TABLE collection_hidden ( kind TEXT NOT NULL, key TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', hidden_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (kind, key) )

table collection_items
  CREATE TABLE collection_items ( id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, original_title TEXT, year INTEGER, poster_url TEXT, overview TEXT, external_id TEXT, collection_type TEXT NOT NULL, media_format TEXT NOT NULL, source TEXT DEFAULT 'manual', status TEXT DEFAULT 'completed', rating INTEGER, review TEXT, is_favorite BOOLEAN DEFAULT 0, watch_date DATE, created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP, updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP )

table comments
  CREATE TABLE comments ( id INTEGER PRIMARY KEY AUTOINCREMENT, post_id INTEGER, author TEXT NOT NULL, content TEXT NOT NULL, likes INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, status TEXT DEFAULT 'approved', ip TEXT DEFAULT '', parent_id INTEGER DEFAULT NULL, is_admin INTEGER DEFAULT 0, email TEXT DEFAULT '', website TEXT DEFAULT '', avatar_url TEXT DEFAULT '', thought_id INTEGER DEFAULT NULL, page TEXT DEFAULT NULL, FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE )

table daily_review_versions
  CREATE TABLE daily_review_versions ( day TEXT NOT NULL CHECK(length(day)=10), revision INTEGER NOT NULL CHECK(revision>0), source_version INTEGER NOT NULL CHECK(source_version>0), source_id TEXT, source_digest BLOB NOT NULL CHECK(length(source_digest)=32), origin TEXT NOT NULL CHECK(origin IN ('paste','import','owner')), content TEXT NOT NULL CHECK(json_valid(content)), received_at INTEGER NOT NULL DEFAULT (unixepoch()), PRIMARY KEY(day,revision) ) WITHOUT ROWID

table document_photos
  CREATE TABLE document_photos ( post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE, url TEXT NOT NULL, caption TEXT NOT NULL DEFAULT '', ordinal INTEGER NOT NULL, PRIMARY KEY(post_id,url) )

table document_photos_pending
  CREATE TABLE document_photos_pending (post_id INTEGER PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE)

table film_history
  CREATE TABLE film_history ( id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, watched_date DATE, rating INTEGER, source TEXT, tmdb_id INTEGER, poster_url TEXT, release_year INTEGER, genres TEXT, notes TEXT, synced_at DATETIME DEFAULT CURRENT_TIMESTAMP, UNIQUE(title, watched_date) )

table friend_links
  CREATE TABLE friend_links ( id INTEGER PRIMARY KEY AUTOINCREMENT, slug TEXT UNIQUE, name TEXT NOT NULL, url TEXT NOT NULL, description TEXT NOT NULL DEFAULT '', feed_url TEXT, email TEXT, message TEXT, status TEXT NOT NULL DEFAULT 'pending', checks TEXT, checked_at DATETIME, ip TEXT, sort_order INTEGER NOT NULL DEFAULT 0, created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP, reviewed_at DATETIME )

table ip_blacklist
  CREATE TABLE ip_blacklist ( id INTEGER PRIMARY KEY AUTOINCREMENT, ip TEXT UNIQUE NOT NULL, reason TEXT DEFAULT '', created_at DATETIME DEFAULT CURRENT_TIMESTAMP )

table keyword_filters
  CREATE TABLE keyword_filters ( id INTEGER PRIMARY KEY AUTOINCREMENT, keyword TEXT UNIQUE NOT NULL, action TEXT DEFAULT 'spam', created_at DATETIME DEFAULT CURRENT_TIMESTAMP )

table link_previews
  CREATE TABLE link_previews ( url TEXT PRIMARY KEY, title TEXT, description TEXT, image TEXT, site_name TEXT, fetched_at TEXT NOT NULL DEFAULT (datetime('now')) )

table manuscript_image_uses
  CREATE TABLE manuscript_image_uses ( post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE, image_id TEXT NOT NULL REFERENCES manuscript_images(id) ON DELETE CASCADE, PRIMARY KEY (post_id, image_id) )

table manuscript_images
  CREATE TABLE manuscript_images ( id TEXT PRIMARY KEY, uploader INTEGER, mime TEXT NOT NULL, image BLOB NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP )

table newsletter_subscribers
  CREATE TABLE newsletter_subscribers ( id INTEGER PRIMARY KEY AUTOINCREMENT, email TEXT UNIQUE NOT NULL, name TEXT, status TEXT DEFAULT 'active', unsubscribe_token TEXT UNIQUE, subscribed_at DATETIME DEFAULT CURRENT_TIMESTAMP, unsubscribed_at DATETIME )

table oauth_users
  CREATE TABLE oauth_users ( id INTEGER PRIMARY KEY AUTOINCREMENT, provider TEXT NOT NULL, provider_id TEXT NOT NULL, display_name TEXT NOT NULL, email TEXT DEFAULT '', avatar_url TEXT DEFAULT '', role TEXT NOT NULL DEFAULT 'USER', linked_to INTEGER DEFAULT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP, UNIQUE(provider, provider_id) )

table page_content
  CREATE TABLE page_content ( key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')) )

table photo_meta
  CREATE TABLE photo_meta ( photo_id TEXT PRIMARY KEY, title TEXT, description TEXT, tags TEXT, tags_en TEXT, featured INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0, updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP )

table poll_votes
  CREATE TABLE poll_votes ( poll_id TEXT NOT NULL, option_key TEXT NOT NULL, count INTEGER NOT NULL DEFAULT 0, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (poll_id, option_key) )

table post_component_versions
  CREATE TABLE post_component_versions ( post_id INTEGER PRIMARY KEY REFERENCES posts(id) ON DELETE CASCADE, versions TEXT NOT NULL )

table post_document_aliases
  CREATE TABLE post_document_aliases ( document_id INTEGER PRIMARY KEY REFERENCES retired_library_documents(id), post_id INTEGER UNIQUE REFERENCES posts(id) ON DELETE SET NULL, working_copy_id INTEGER UNIQUE REFERENCES posts(id) ON DELETE SET NULL )

table post_reactions
  CREATE TABLE post_reactions ( post_id INTEGER NOT NULL, emoji TEXT NOT NULL, count INTEGER DEFAULT 0, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP, PRIMARY KEY (post_id, emoji), FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE )

table post_slug_history
  CREATE TABLE post_slug_history ( old_slug TEXT PRIMARY KEY, post_id INTEGER NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE )

table post_tags
  CREATE TABLE post_tags ( post_id INTEGER, tag_id INTEGER, PRIMARY KEY (post_id, tag_id), FOREIGN KEY (post_id) REFERENCES posts(id) ON DELETE CASCADE, FOREIGN KEY (tag_id) REFERENCES tags(id) ON DELETE CASCADE )

table posts
  CREATE TABLE posts ( id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, content TEXT NOT NULL, excerpt TEXT, category TEXT, status TEXT DEFAULT 'published', author TEXT DEFAULT 'Koimsurai', view_count INTEGER DEFAULT 0, likes INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP, layout_type TEXT DEFAULT 'record', source_language TEXT DEFAULT 'zh-TW', title_en TEXT, content_en TEXT, excerpt_en TEXT, title_zh_cn TEXT, content_zh_cn TEXT, excerpt_zh_cn TEXT, title_ja TEXT, content_ja TEXT, excerpt_ja TEXT, title_ko TEXT, content_ko TEXT, excerpt_ko TEXT, series_name TEXT DEFAULT NULL, series_order INTEGER DEFAULT NULL, allow_comments INTEGER DEFAULT 1 , format TEXT DEFAULT 'markdown', slug TEXT, excerpt_links TEXT, publish_at DATETIME, newsletter_pending INTEGER NOT NULL DEFAULT 0, trashed_at DATETIME, trashed_from TEXT, title_zh_tw TEXT, content_zh_tw TEXT, excerpt_zh_tw TEXT, content_revision INTEGER NOT NULL DEFAULT 1, content_origin TEXT CHECK (content_origin IS NULL OR json_valid(content_origin)))

table reaction_events
  CREATE TABLE reaction_events ( id INTEGER PRIMARY KEY AUTOINCREMENT, created_at TEXT NOT NULL DEFAULT (datetime('now')), kind TEXT NOT NULL, target_id INTEGER, value TEXT NOT NULL, delta INTEGER NOT NULL, country TEXT, referrer TEXT, device TEXT, locale TEXT )

table recording_audio
  CREATE TABLE recording_audio ( recording_id INTEGER PRIMARY KEY REFERENCES recordings(id) ON DELETE CASCADE, sha256 TEXT NOT NULL CHECK (length(sha256)=64), mime TEXT NOT NULL, data BLOB NOT NULL CHECK (length(data) BETWEEN 1 AND 52428800) )

table recording_auto_tags
  CREATE TABLE recording_auto_tags( recording_id INTEGER NOT NULL REFERENCES recordings(id) ON DELETE CASCADE, tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE, excluded INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(recording_id,tag_id) )

table recording_jobs
  CREATE TABLE recording_jobs( recording_id INTEGER PRIMARY KEY REFERENCES recordings(id) ON DELETE CASCADE, state TEXT NOT NULL CHECK(state IN ('waiting','processing','done','failed','cancelled')), attempts INTEGER NOT NULL DEFAULT 0, ready_at INTEGER NOT NULL DEFAULT 0, lease TEXT, result TEXT CHECK (result IS NULL OR json_valid(result)), owner_number INTEGER, error TEXT, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP )

table recording_owner_voice
  CREATE TABLE recording_owner_voice( singleton INTEGER PRIMARY KEY CHECK(singleton=1), revision INTEGER NOT NULL, encrypted TEXT, registered_at TEXT )

table recording_processing
  CREATE TABLE recording_processing ( recording_id INTEGER PRIMARY KEY REFERENCES recordings(id) ON DELETE CASCADE, capture TEXT CHECK (capture IS NULL OR json_valid(capture)), speech TEXT CHECK (speech IS NULL OR json_valid(speech)) )

table recording_transcripts
  CREATE TABLE recording_transcripts ( recording_id INTEGER NOT NULL REFERENCES recordings(id) ON DELETE CASCADE, source_version INTEGER NOT NULL, body TEXT NOT NULL, PRIMARY KEY (recording_id,source_version) )

table recordings
  CREATE TABLE recordings ( id INTEGER PRIMARY KEY AUTOINCREMENT, scope TEXT NOT NULL, external_id TEXT NOT NULL, source_version INTEGER NOT NULL CHECK (source_version > 0), source_title TEXT NOT NULL, recorded_at TEXT, transcript_version INTEGER, custom_title TEXT, notes TEXT NOT NULL DEFAULT '', revision INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, UNIQUE (scope, external_id) )

table resource_assets
  CREATE TABLE resource_assets ( id TEXT PRIMARY KEY, url TEXT NOT NULL UNIQUE, title TEXT NOT NULL, published INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 1, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP )

table resource_document_links
  CREATE TABLE resource_document_links ( post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE, target TEXT NOT NULL, PRIMARY KEY(post_id,target) )

table resource_edits
  CREATE TABLE resource_edits ( key TEXT PRIMARY KEY, body TEXT NOT NULL CHECK(json_valid(body)), updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP )

table resource_meta
  CREATE TABLE resource_meta ( key TEXT PRIMARY KEY, category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL, trashed_at TEXT , bookmark_revision INTEGER, bookmark_updated_at TEXT)

table resource_tags
  CREATE TABLE resource_tags ( key TEXT NOT NULL REFERENCES resource_meta(key) ON DELETE CASCADE, tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE, PRIMARY KEY(key,tag_id) )

table retired_library_document_versions
  CREATE TABLE "retired_library_document_versions" ( document_id INTEGER NOT NULL REFERENCES "retired_library_documents"(id) ON DELETE CASCADE, revision INTEGER NOT NULL, title TEXT NOT NULL, kind TEXT NOT NULL, topic TEXT NOT NULL, project_id TEXT NOT NULL DEFAULT '', visibility TEXT NOT NULL, body TEXT NOT NULL, action TEXT NOT NULL, saved_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ','now')), PRIMARY KEY (document_id, revision) )

table retired_library_documents
  CREATE TABLE "retired_library_documents" ( id INTEGER PRIMARY KEY AUTOINCREMENT, source TEXT NOT NULL, source_ref TEXT NOT NULL DEFAULT '', source_key TEXT UNIQUE, revision INTEGER NOT NULL DEFAULT 1, published_revision INTEGER, archived INTEGER NOT NULL DEFAULT 0 )

table site_counters
  CREATE TABLE site_counters ( key TEXT PRIMARY KEY, count INTEGER NOT NULL DEFAULT 0, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP )

table site_settings
  CREATE TABLE site_settings ( key TEXT PRIMARY KEY, value TEXT NOT NULL, updated_at TEXT NOT NULL DEFAULT (datetime('now')) )

table sync_state
  CREATE TABLE sync_state ( key TEXT PRIMARY KEY, value TEXT, updated_at DATETIME DEFAULT CURRENT_TIMESTAMP )

table tags
  CREATE TABLE tags ( id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE NOT NULL, created_at DATETIME DEFAULT CURRENT_TIMESTAMP , name_en TEXT, name_ja TEXT, name_ko TEXT, name_zh_cn TEXT, name_zh_tw TEXT)

table task_deliveries
  CREATE TABLE task_deliveries ( id INTEGER PRIMARY KEY, source_id TEXT NOT NULL REFERENCES task_sources(id), event_id TEXT NOT NULL, digest BLOB NOT NULL CHECK(length(digest) = 32), outcome TEXT NOT NULL CHECK(outcome IN ('attention','failure','success')), title TEXT, message TEXT, received_at INTEGER NOT NULL DEFAULT (unixepoch()), read_at INTEGER, revision INTEGER NOT NULL DEFAULT 1, CHECK((title IS NOT NULL AND message IS NOT NULL) OR (outcome = 'success' AND title IS NULL AND message IS NULL AND read_at IS NULL)), UNIQUE(source_id,event_id) )

table task_sources
  CREATE TABLE task_sources ( id TEXT PRIMARY KEY NOT NULL, endpoint_id TEXT NOT NULL UNIQUE, public_key BLOB NOT NULL UNIQUE CHECK(length(public_key) = 32), name TEXT NOT NULL, include_success INTEGER NOT NULL CHECK(include_success IN (0,1)), revision INTEGER NOT NULL DEFAULT 1, created_at INTEGER NOT NULL DEFAULT (unixepoch()), revoked_at INTEGER )

table thought_images
  CREATE TABLE thought_images ( thought_id INTEGER NOT NULL REFERENCES thoughts(id) ON DELETE CASCADE, ordinal INTEGER NOT NULL CHECK(ordinal BETWEEN 0 AND 3), url TEXT NOT NULL, alt TEXT NOT NULL DEFAULT '', width INTEGER, height INTEGER, PRIMARY KEY(thought_id, ordinal), UNIQUE(thought_id, url) )

table thought_tags
  CREATE TABLE thought_tags ( thought_id INTEGER NOT NULL REFERENCES thoughts(id) ON DELETE CASCADE, tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE, PRIMARY KEY (thought_id, tag_id) )

table thoughts
  CREATE TABLE thoughts ( id INTEGER PRIMARY KEY AUTOINCREMENT, content TEXT NOT NULL, ref_type TEXT, ref_url TEXT, ref_json TEXT, likes INTEGER DEFAULT 0, dislikes INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP, updated_at DATETIME, edited INTEGER DEFAULT 0 , verb TEXT, category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL, content_origin TEXT CHECK (content_origin IS NULL OR json_valid(content_origin)), status TEXT NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','published')), review_revision INTEGER NOT NULL DEFAULT 1)

table tv_history
  CREATE TABLE tv_history ( id INTEGER PRIMARY KEY AUTOINCREMENT, series_name TEXT NOT NULL, episode_label TEXT, watched_date DATE, source TEXT, tmdb_id INTEGER, poster_url TEXT, genres TEXT, synced_at DATETIME DEFAULT CURRENT_TIMESTAMP, UNIQUE(series_name, episode_label, watched_date) )

table tw_books
  CREATE TABLE tw_books ( id INTEGER PRIMARY KEY, isbn TEXT NOT NULL UNIQUE, -- ISBN-13，去掉連字號 title TEXT NOT NULL, author TEXT, publisher TEXT, edition TEXT, pub_date TEXT, -- 國圖給的是「預訂出版日」，日可能是 00（2025-01-00） pages INTEGER, price TEXT, binding TEXT, language TEXT, category TEXT, -- 常用分類 subject TEXT, -- 圖書主題 audience TEXT, keywords TEXT, translated TEXT, ym TEXT NOT NULL, -- 出自哪個月份的檔（YYYYMM） updated_at TEXT NOT NULL DEFAULT (datetime('now')) )

table tw_books_fts
  CREATE VIRTUAL TABLE tw_books_fts USING fts5( title, author, publisher, content = 'tw_books', content_rowid = 'id', tokenize = 'trigram' )

table tw_books_fts_config
  CREATE TABLE 'tw_books_fts_config'(k PRIMARY KEY, v) WITHOUT ROWID

table tw_books_fts_data
  CREATE TABLE 'tw_books_fts_data'(id INTEGER PRIMARY KEY, block BLOB)

table tw_books_fts_docsize
  CREATE TABLE 'tw_books_fts_docsize'(id INTEGER PRIMARY KEY, sz BLOB)

table tw_books_fts_idx
  CREATE TABLE 'tw_books_fts_idx'(segid, term, pgno, PRIMARY KEY(segid, term)) WITHOUT ROWID

table tw_isbn_months
  CREATE TABLE tw_isbn_months ( ym TEXT PRIMARY KEY, last_modified TEXT, rows INTEGER NOT NULL, fetched_at TEXT NOT NULL DEFAULT (datetime('now')) )

table users
  CREATE TABLE users ( id INTEGER PRIMARY KEY AUTOINCREMENT, username TEXT UNIQUE NOT NULL, password_hash TEXT NOT NULL, role TEXT DEFAULT 'admin', created_at DATETIME DEFAULT CURRENT_TIMESTAMP )

table watch_favorites
  CREATE TABLE watch_favorites ( id INTEGER PRIMARY KEY AUTOINCREMENT, tmdb_id INTEGER NOT NULL, kind TEXT NOT NULL DEFAULT 'film', rating INTEGER DEFAULT 5, quote TEXT DEFAULT '', poster_url TEXT, year INTEGER, sort_order INTEGER DEFAULT 0, created_at DATETIME DEFAULT CURRENT_TIMESTAMP )

table web_vitals
  CREATE TABLE web_vitals ( id INTEGER PRIMARY KEY AUTOINCREMENT, metric TEXT NOT NULL, value REAL NOT NULL, rating TEXT NOT NULL, path TEXT NOT NULL, is_mobile INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL DEFAULT (datetime('now')) , target TEXT, load_state TEXT, shift_path TEXT, lcp_phases TEXT, nav_type TEXT, detail TEXT, gpu TEXT)

table x_imports
  CREATE TABLE x_imports ( source_id TEXT PRIMARY KEY, kind TEXT NOT NULL CHECK(kind IN ('document','update')), item_id INTEGER NOT NULL, fingerprint BLOB NOT NULL, synced_revision INTEGER NOT NULL, UNIQUE(kind,item_id) )

trigger categories_no_self_insert
  CREATE TRIGGER categories_no_self_insert AFTER INSERT ON categories WHEN NEW.parent_id = NEW.id BEGIN SELECT RAISE(ABORT, 'category_cycle'); END

trigger categories_prevent_cycle
  CREATE TRIGGER categories_prevent_cycle BEFORE UPDATE OF parent_id ON categories WHEN NEW.parent_id IS NOT NULL AND EXISTS ( SELECT 1 FROM category_branch WHERE ancestor_id = OLD.id AND category_id = NEW.parent_id ) BEGIN SELECT RAISE(ABORT, 'category_cycle'); END

trigger document_photos_insert
  CREATE TRIGGER document_photos_insert AFTER INSERT ON posts BEGIN INSERT OR IGNORE INTO document_photos_pending VALUES (NEW.id); END

trigger document_photos_update
  CREATE TRIGGER document_photos_update AFTER UPDATE OF content,source_language,content_en,title_en,content_zh_cn,title_zh_cn,content_zh_tw,title_zh_tw,content_ja,title_ja,content_ko,title_ko ON posts BEGIN INSERT OR IGNORE INTO document_photos_pending VALUES (NEW.id); END

trigger posts_content_revision
  CREATE TRIGGER posts_content_revision AFTER UPDATE OF title, content, excerpt, status, slug, updated_at ON posts BEGIN UPDATE posts SET content_revision = OLD.content_revision + 1 WHERE id = NEW.id; END

trigger recording_job_trashed
  CREATE TRIGGER recording_job_trashed AFTER UPDATE OF trashed_at ON resource_meta WHEN NEW.key GLOB 'recording:*' AND NEW.trashed_at IS NOT NULL BEGIN UPDATE recording_jobs SET state='cancelled',lease=NULL,error=NULL,updated_at=CURRENT_TIMESTAMP WHERE recording_id=cast(substr(NEW.key,11) as integer) AND state IN ('processing','waiting','failed'); END

trigger remove_post_edit
  CREATE TRIGGER remove_post_edit AFTER DELETE ON posts BEGIN DELETE FROM resource_edits WHERE key='document:'||OLD.id; END

trigger remove_thought_edit
  CREATE TRIGGER remove_thought_edit AFTER DELETE ON thoughts BEGIN DELETE FROM resource_edits WHERE key='thought:'||OLD.id; DELETE FROM resource_meta WHERE key='thought:'||OLD.id; END

trigger thought_image_review_added
  CREATE TRIGGER thought_image_review_added AFTER INSERT ON thought_images BEGIN UPDATE thoughts SET review_revision=review_revision+1 WHERE id=NEW.thought_id; END

trigger thought_image_review_removed
  CREATE TRIGGER thought_image_review_removed AFTER DELETE ON thought_images BEGIN UPDATE thoughts SET review_revision=review_revision+1 WHERE id=OLD.thought_id; END

trigger thought_tags_review_added
  CREATE TRIGGER thought_tags_review_added AFTER INSERT ON thought_tags BEGIN UPDATE thoughts SET review_revision = review_revision + 1 WHERE id = NEW.thought_id; END

trigger thought_tags_review_removed
  CREATE TRIGGER thought_tags_review_removed AFTER DELETE ON thought_tags BEGIN UPDATE thoughts SET review_revision = review_revision + 1 WHERE id = OLD.thought_id; END

trigger thoughts_review_revision
  CREATE TRIGGER thoughts_review_revision AFTER UPDATE OF content, ref_type, ref_url, ref_json, content_origin, verb, category_id, status, created_at ON thoughts BEGIN UPDATE thoughts SET review_revision = review_revision + 1 WHERE id = NEW.id; END

trigger tw_books_ad
  CREATE TRIGGER tw_books_ad AFTER DELETE ON tw_books BEGIN INSERT INTO tw_books_fts(tw_books_fts, rowid, title, author, publisher) VALUES ('delete', old.id, old.title, old.author, old.publisher); END

trigger tw_books_ai
  CREATE TRIGGER tw_books_ai AFTER INSERT ON tw_books BEGIN INSERT INTO tw_books_fts(rowid, title, author, publisher) VALUES (new.id, new.title, new.author, new.publisher); END

trigger tw_books_au
  CREATE TRIGGER tw_books_au AFTER UPDATE ON tw_books BEGIN INSERT INTO tw_books_fts(tw_books_fts, rowid, title, author, publisher) VALUES ('delete', old.id, old.title, old.author, old.publisher); INSERT INTO tw_books_fts(rowid, title, author, publisher) VALUES (new.id, new.title, new.author, new.publisher); END

view category_branch
  CREATE VIEW category_branch AS WITH RECURSIVE branch(ancestor_id, category_id) AS ( SELECT id, id FROM categories UNION ALL SELECT branch.ancestor_id, c.id FROM branch JOIN categories c ON c.parent_id = branch.category_id ) SELECT ancestor_id, category_id FROM branch

view owner_resource_catalog
  CREATE VIEW owner_resource_catalog AS SELECT * FROM resource_catalog UNION ALL SELECT 'recording:'||r.id, 'recording', cast(r.id AS TEXT), coalesce(r.custom_title,r.source_title), substr(r.notes,1,300), '', CASE WHEN m.trashed_at IS NULL THEN 'draft' ELSE 'trashed' END, r.revision,r.updated_at,0,c.name, (SELECT json_group_array(g.name ORDER BY g.name) FROM resource_tags t JOIN tags g ON g.id=t.tag_id WHERE t.key='recording:'||r.id), r.source_title||' '||r.notes||' '||coalesce(r.recorded_at,'')||' '||coalesce(b.body,'') ||' '||coalesce(p.speech->>'$.cleaned_vtt','')||' '||coalesce(p.speech->>'$.raw_vtt','') ||' '||coalesce(p.capture->>'$.session_id','') FROM recordings r LEFT JOIN recording_transcripts b ON b.recording_id=r.id AND b.source_version=r.transcript_version LEFT JOIN recording_processing p ON p.recording_id=r.id LEFT JOIN resource_meta m ON m.key='recording:'||r.id LEFT JOIN categories c ON c.id=m.category_id

view resource_catalog
  CREATE VIEW resource_catalog AS SELECT s.key,s.kind,s.id, coalesce(e.body->>'$.title',s.title) title, coalesce(e.body->>'$.summary',s.summary,'') summary,coalesce(e.body->>'$.url',s.url,'') url, CASE WHEN m.trashed_at IS NOT NULL THEN 'trashed' ELSE s.status END status, coalesce(m.bookmark_revision,s.revision) revision, coalesce(e.updated_at,m.bookmark_updated_at,s.updated_at) updated_at,e.key IS NOT NULL modified, CASE WHEN s.kind IN ('image','resource') THEN c.name WHEN e.key IS NOT NULL THEN e.body->>'$.category' ELSE s.category END category, coalesce(e.body->>'$.tags',s.tags,(SELECT json_group_array(g.name ORDER BY g.name) FROM resource_tags t JOIN tags g ON g.id=t.tag_id WHERE t.key=s.key)) tags, coalesce(e.body->>'$.content',s.searchable,'') searchable FROM resource_sources s LEFT JOIN resource_edits e ON e.key=s.key LEFT JOIN resource_meta m ON m.key=s.key LEFT JOIN categories c ON c.id=m.category_id

view resource_dependencies
  CREATE VIEW resource_dependencies(source,target) AS SELECT 'document:'||post_id,target FROM resource_document_links UNION ALL SELECT l.source,'image:'||a.id FROM resource_image_links l JOIN resource_assets a ON l.url=a.url

view resource_image_links
  CREATE VIEW resource_image_links(source,url) AS SELECT 'document:'||u.post_id,'/api/manuscript-images/'||u.image_id FROM manuscript_image_uses u UNION ALL SELECT 'thought:'||i.thought_id,i.url FROM thought_images i UNION ALL SELECT 'document:'||p.id,a.url FROM resource_assets a JOIN posts p ON a.url LIKE '/uploads/%' AND (instr(p.content,a.url)>0 OR (trim(p.title_en)<>'' AND instr(p.content_en,a.url)>0) OR (trim(p.title_ja)<>'' AND instr(p.content_ja,a.url)>0) OR (trim(p.title_ko)<>'' AND instr(p.content_ko,a.url)>0) OR (trim(p.title_zh_cn)<>'' AND instr(p.content_zh_cn,a.url)>0) OR (trim(p.title_zh_tw)<>'' AND instr(p.content_zh_tw,a.url)>0))

view resource_sources
  CREATE VIEW resource_sources(key,kind,id,title,summary,url,status,revision,updated_at,category,tags,searchable) AS SELECT 'document:'||p.id,'document',CAST(p.id AS TEXT),p.title,coalesce(p.excerpt,''), '/blog/'||coalesce(nullif(p.slug,''),p.id),p.status,p.content_revision,coalesce(p.updated_at,p.created_at),p.category, (SELECT json_group_array(g.name ORDER BY g.name) FROM post_tags t JOIN tags g ON g.id=t.tag_id WHERE t.post_id=p.id), p.content FROM posts p UNION ALL SELECT 'thought:'||t.id,'thought',CAST(t.id AS TEXT), coalesce(nullif(substr(trim(t.content),1,100),''),CASE WHEN json_valid(t.ref_json) THEN json_extract(t.ref_json,'$.title') END,nullif(t.ref_url,''),'#'||t.id), substr(trim(t.content),1,300),'/thinking/'||t.id,t.status,t.review_revision,coalesce(t.updated_at,t.created_at),c.name, (SELECT json_group_array(g.name ORDER BY g.name) FROM thought_tags tt JOIN tags g ON g.id=tt.tag_id WHERE tt.thought_id=t.id),t.content FROM thoughts t LEFT JOIN categories c ON c.id=t.category_id UNION ALL SELECT 'resource:'||(j.value->>'$.id'),'resource',j.value->>'$.id',j.value->>'$.title',j.value->>'$.note',j.value->>'$.url', CASE WHEN j.value->>'$.published' THEN 'published' ELSE 'draft' END,p.value->>'$.revision',p.updated_at,NULL,NULL,j.value->>'$.author' FROM page_content p,json_each(p.value,'$.items') j WHERE p.key='reading_library' UNION ALL SELECT 'image:'||id,'image',id,title,'',url,CASE WHEN published THEN 'published' ELSE 'draft' END,revision,updated_at,NULL,NULL,'' FROM resource_assets

view resource_usage
  CREATE VIEW resource_usage(target,source,label) AS SELECT 'document:'||(j.value->>'$.showcase.documents.introduction'),'product:'||(j.value->>'$.id'),j.value->>'$.name' FROM page_content p,json_each(p.value,'$.projects') j WHERE p.key='project_register' UNION ALL SELECT 'document:'||d.value,'product:'||(j.value->>'$.id'),j.value->>'$.name' FROM page_content p,json_each(p.value,'$.projects') j,json_each(j.value,'$.showcase.documents.related') d WHERE p.key='project_register' UNION ALL SELECT (j.value->>'$.kind')||':'||(j.value->>'$.id'),p.key,coalesce(nullif(p.value->>'$.title',''),p.key) FROM page_content p,json_each(p.value,'$.items') j WHERE p.key='perspectives' OR p.key GLOB 'world_*' UNION ALL SELECT d.target,d.source,s.title FROM resource_dependencies d JOIN resource_sources s ON s.key=d.source UNION ALL SELECT 'image:'||a.id,e.key,e.body->>'$.title' FROM resource_edits e JOIN resource_assets a ON instr(e.body,a.url)>0 WHERE e.key GLOB 'document:*' OR e.key GLOB 'thought:*' UNION ALL SELECT l.value,e.key,e.body->>'$.title' FROM resource_edits e,json_each(e.body,'$.links') l

