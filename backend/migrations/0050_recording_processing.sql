-- Device marks and machine transcripts are owner data. The raw attachment
-- and the versioned source transcript keep their own identities.
CREATE TABLE recording_processing (
    recording_id INTEGER PRIMARY KEY REFERENCES recordings(id) ON DELETE CASCADE,
    capture TEXT CHECK (capture IS NULL OR json_valid(capture)),
    speech TEXT CHECK (speech IS NULL OR json_valid(speech))
);

DROP VIEW owner_resource_catalog;
CREATE VIEW owner_resource_catalog AS
SELECT * FROM resource_catalog
UNION ALL
SELECT 'recording:'||r.id, 'recording', cast(r.id AS TEXT),
       coalesce(r.custom_title,r.source_title), substr(r.notes,1,300), '',
       CASE WHEN m.trashed_at IS NULL THEN 'draft' ELSE 'trashed' END,
       r.revision,r.updated_at,0,c.name,
       (SELECT json_group_array(g.name ORDER BY g.name) FROM resource_tags t JOIN tags g ON g.id=t.tag_id
          WHERE t.key='recording:'||r.id),
       r.source_title||' '||r.notes||' '||coalesce(r.recorded_at,'')||' '||coalesce(b.body,'')
       ||' '||coalesce(p.speech->>'$.cleaned_vtt','')||' '||coalesce(p.speech->>'$.raw_vtt','')
       ||' '||coalesce(p.capture->>'$.session_id','')
FROM recordings r
LEFT JOIN recording_transcripts b ON b.recording_id=r.id AND b.source_version=r.transcript_version
LEFT JOIN recording_processing p ON p.recording_id=r.id
LEFT JOIN resource_meta m ON m.key='recording:'||r.id
LEFT JOIN categories c ON c.id=m.category_id;
