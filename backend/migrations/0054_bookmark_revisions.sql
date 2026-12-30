-- The complete reading list still has one compare-and-swap revision. A
-- bookmark editor, source receipt or scene only depends on the selected item.
-- The service seeds existing entries after checking old upload digests.
ALTER TABLE resource_meta ADD COLUMN bookmark_revision INTEGER;
ALTER TABLE resource_meta ADD COLUMN bookmark_updated_at TEXT;

DROP VIEW resource_catalog;
CREATE VIEW resource_catalog AS
SELECT s.key,s.kind,s.id,
    coalesce(e.body->>'$.title',s.title) title,
    coalesce(e.body->>'$.summary',s.summary,'') summary,coalesce(e.body->>'$.url',s.url,'') url,
    CASE WHEN m.trashed_at IS NOT NULL THEN 'trashed' ELSE s.status END status,
    coalesce(m.bookmark_revision,s.revision) revision,
    coalesce(e.updated_at,m.bookmark_updated_at,s.updated_at) updated_at,e.key IS NOT NULL modified,
    CASE WHEN s.kind IN ('image','resource') THEN c.name WHEN e.key IS NOT NULL THEN e.body->>'$.category' ELSE s.category END category,
    coalesce(e.body->>'$.tags',s.tags,(SELECT json_group_array(g.name ORDER BY g.name) FROM resource_tags t JOIN tags g ON g.id=t.tag_id WHERE t.key=s.key)) tags,
    coalesce(e.body->>'$.content',s.searchable,'') searchable
FROM resource_sources s LEFT JOIN resource_edits e ON e.key=s.key
LEFT JOIN resource_meta m ON m.key=s.key LEFT JOIN categories c ON c.id=m.category_id;
