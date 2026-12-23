-- For the limit on how fast one person can post.
CREATE INDEX posts_by_account ON posts(account_id, created_at);
CREATE INDEX comments_by_account ON comments(account_id, created_at);
