-- A missing origin means the author has not identified the source.
ALTER TABLE posts ADD COLUMN content_origin TEXT CHECK (content_origin IS NULL OR json_valid(content_origin));
ALTER TABLE thoughts ADD COLUMN content_origin TEXT CHECK (content_origin IS NULL OR json_valid(content_origin));
