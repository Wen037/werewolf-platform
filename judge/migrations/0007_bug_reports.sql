-- The first table only allows the categories it was made with. A new column takes over without that check, so the table
-- and its replies and likes stay as they are. The worker already refuses a category that is not in shared/posts.ts.
ALTER TABLE posts ADD COLUMN new_category TEXT NOT NULL DEFAULT 'chat';
UPDATE posts SET new_category = category;
ALTER TABLE posts DROP COLUMN category;
ALTER TABLE posts RENAME COLUMN new_category TO category;
