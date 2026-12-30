-- Existing content owns its stable key and public version. Only unpublished edits to
-- live records need a second representation. Never copy image bytes or engagement.
CREATE TABLE resource_edits (
    key TEXT PRIMARY KEY, body TEXT NOT NULL CHECK(json_valid(body)),
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE resource_assets (
    id TEXT PRIMARY KEY, url TEXT NOT NULL UNIQUE, title TEXT NOT NULL,
    published INTEGER NOT NULL DEFAULT 0, revision INTEGER NOT NULL DEFAULT 1,
    updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE TABLE resource_meta (
    key TEXT PRIMARY KEY, category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL,
    trashed_at TEXT
);
CREATE TABLE resource_tags (
    key TEXT NOT NULL REFERENCES resource_meta(key) ON DELETE CASCADE,
    tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY(key,tag_id)
);
CREATE INDEX resource_tags_by_tag ON resource_tags(tag_id);
CREATE TRIGGER remove_post_edit AFTER DELETE ON posts BEGIN
    DELETE FROM resource_edits WHERE key='document:'||OLD.id;
END;
CREATE TRIGGER remove_thought_edit AFTER DELETE ON thoughts BEGIN
    DELETE FROM resource_edits WHERE key='thought:'||OLD.id;
    DELETE FROM resource_meta WHERE key='thought:'||OLD.id;
END;

-- Keys are namespaced so existing numeric ids and public addresses stay intact.
CREATE VIEW resource_sources(key,kind,id,title,summary,url,status,revision,updated_at,category,tags,searchable) AS
SELECT 'document:'||p.id,'document',CAST(p.id AS TEXT),p.title,coalesce(p.excerpt,''),
    '/blog/'||coalesce(nullif(p.slug,''),p.id),p.status,p.content_revision,coalesce(p.updated_at,p.created_at),p.category,
    (SELECT json_group_array(g.name ORDER BY g.name) FROM post_tags t JOIN tags g ON g.id=t.tag_id WHERE t.post_id=p.id),
    p.content
FROM posts p
UNION ALL
SELECT 'thought:'||t.id,'thought',CAST(t.id AS TEXT),
    coalesce(nullif(substr(trim(t.content),1,100),''),CASE WHEN json_valid(t.ref_json) THEN json_extract(t.ref_json,'$.title') END,nullif(t.ref_url,''),'#'||t.id),
    substr(trim(t.content),1,300),'/thinking/'||t.id,t.status,t.review_revision,coalesce(t.updated_at,t.created_at),c.name,
    (SELECT json_group_array(g.name ORDER BY g.name) FROM thought_tags tt JOIN tags g ON g.id=tt.tag_id WHERE tt.thought_id=t.id),t.content
FROM thoughts t LEFT JOIN categories c ON c.id=t.category_id
UNION ALL
SELECT 'resource:'||(j.value->>'$.id'),'resource',j.value->>'$.id',j.value->>'$.title',j.value->>'$.note',j.value->>'$.url',
    CASE WHEN j.value->>'$.published' THEN 'published' ELSE 'draft' END,p.value->>'$.revision',p.updated_at,NULL,NULL,j.value->>'$.author'
FROM page_content p,json_each(p.value,'$.items') j WHERE p.key='reading_library'
UNION ALL
SELECT 'image:'||id,'image',id,title,'',url,CASE WHEN published THEN 'published' ELSE 'draft' END,revision,updated_at,NULL,NULL,''
FROM resource_assets;

CREATE VIEW resource_catalog AS
SELECT s.key,s.kind,s.id,
    coalesce(e.body->>'$.title',s.title) title,
    coalesce(e.body->>'$.summary',s.summary,'') summary,coalesce(e.body->>'$.url',s.url,'') url,
    CASE WHEN m.trashed_at IS NOT NULL THEN 'trashed' ELSE s.status END status,
    s.revision,coalesce(e.updated_at,s.updated_at) updated_at,e.key IS NOT NULL modified,
    CASE WHEN s.kind IN ('image','resource') THEN c.name WHEN e.key IS NOT NULL THEN e.body->>'$.category' ELSE s.category END category,
    coalesce(e.body->>'$.tags',s.tags,(SELECT json_group_array(g.name ORDER BY g.name) FROM resource_tags t JOIN tags g ON g.id=t.tag_id WHERE t.key=s.key)) tags,
    coalesce(e.body->>'$.content',s.searchable,'') searchable
FROM resource_sources s LEFT JOIN resource_edits e ON e.key=s.key
LEFT JOIN resource_meta m ON m.key=s.key LEFT JOIN categories c ON c.id=m.category_id;

-- A read-through reverse index. Existing page edits, reorderings and withdrawals
-- are immediately reflected, with no second list of editable relationships.
CREATE VIEW resource_usage(target,source,label) AS
SELECT 'document:'||(j.value->>'$.showcase.documents.introduction'),'product:'||(j.value->>'$.id'),j.value->>'$.name'
FROM page_content p,json_each(p.value,'$.projects') j WHERE p.key='project_register'
UNION ALL
SELECT 'document:'||d.value,'product:'||(j.value->>'$.id'),j.value->>'$.name'
FROM page_content p,json_each(p.value,'$.projects') j,json_each(j.value,'$.showcase.documents.related') d WHERE p.key='project_register'
UNION ALL
SELECT (j.value->>'$.kind')||':'||(j.value->>'$.id'),p.key,coalesce(nullif(p.value->>'$.title',''),p.key)
FROM page_content p,json_each(p.value,'$.items') j WHERE p.key='perspectives' OR p.key GLOB 'world_*'
UNION ALL
SELECT d.target,d.source,s.title FROM resource_dependencies d JOIN resource_sources s ON s.key=d.source
UNION ALL
SELECT 'image:'||a.id,e.key,e.body->>'$.title' FROM resource_edits e JOIN resource_assets a ON instr(e.body,a.url)>0
WHERE e.key GLOB 'document:*' OR e.key GLOB 'thought:*'
UNION ALL SELECT l.value,e.key,e.body->>'$.title' FROM resource_edits e,json_each(e.body,'$.links') l;
-- Publication checks read the actual attachment grants, never a pending edit.
CREATE VIEW resource_image_links(source,url) AS
SELECT 'document:'||u.post_id,'/api/manuscript-images/'||u.image_id FROM manuscript_image_uses u
UNION ALL SELECT 'thought:'||i.thought_id,i.url FROM thought_images i
UNION ALL SELECT 'document:'||p.id,a.url FROM resource_assets a JOIN posts p
ON a.url LIKE '/uploads/%' AND (instr(p.content,a.url)>0
    OR (trim(p.title_en)<>'' AND instr(p.content_en,a.url)>0)
    OR (trim(p.title_ja)<>'' AND instr(p.content_ja,a.url)>0)
    OR (trim(p.title_ko)<>'' AND instr(p.content_ko,a.url)>0)
    OR (trim(p.title_zh_cn)<>'' AND instr(p.content_zh_cn,a.url)>0)
    OR (trim(p.title_zh_tw)<>'' AND instr(p.content_zh_tw,a.url)>0));
-- Body links inserted by either editor have stable, resolvable destinations.
CREATE TABLE resource_document_links (
    post_id INTEGER NOT NULL REFERENCES posts(id) ON DELETE CASCADE,
    target TEXT NOT NULL,
    PRIMARY KEY(post_id,target)
);
CREATE INDEX document_links_target ON resource_document_links(target);
CREATE VIEW resource_dependencies(source,target) AS
SELECT 'document:'||post_id,target FROM resource_document_links
UNION ALL SELECT l.source,'image:'||a.id FROM resource_image_links l JOIN resource_assets a ON l.url=a.url;
