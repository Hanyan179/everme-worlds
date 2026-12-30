-- Existing categories stay at the root; existing updates start unclassified.
ALTER TABLE categories ADD COLUMN parent_id INTEGER REFERENCES categories(id) ON DELETE RESTRICT;
CREATE INDEX idx_categories_parent ON categories(parent_id);
ALTER TABLE thoughts ADD COLUMN category_id INTEGER REFERENCES categories(id) ON DELETE SET NULL;
CREATE INDEX idx_thoughts_category ON thoughts(category_id);
CREATE TABLE thought_tags (
    thought_id INTEGER NOT NULL REFERENCES thoughts(id) ON DELETE CASCADE,
    tag_id INTEGER NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
    PRIMARY KEY (thought_id, tag_id)
);
CREATE INDEX idx_thought_tags_tag ON thought_tags(tag_id);
-- One row per ancestor / descendant pair, including the node itself.
CREATE VIEW category_branch AS
WITH RECURSIVE branch(ancestor_id, category_id) AS (
    SELECT id, id FROM categories
    UNION ALL
    SELECT branch.ancestor_id, c.id FROM branch JOIN categories c ON c.parent_id = branch.category_id
)
SELECT ancestor_id, category_id FROM branch;

CREATE TRIGGER categories_prevent_cycle BEFORE UPDATE OF parent_id ON categories
WHEN NEW.parent_id IS NOT NULL AND EXISTS (
    SELECT 1 FROM category_branch WHERE ancestor_id = OLD.id AND category_id = NEW.parent_id
)
BEGIN
    SELECT RAISE(ABORT, 'category_cycle');
END;
CREATE TRIGGER categories_no_self_insert AFTER INSERT ON categories
WHEN NEW.parent_id = NEW.id
BEGIN
    SELECT RAISE(ABORT, 'category_cycle');
END;
