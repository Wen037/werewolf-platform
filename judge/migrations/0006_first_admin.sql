-- The site owner wrote the first post. Admins can delete anyone's posts and comments.
UPDATE accounts SET is_admin = 1 WHERE id = (SELECT account_id FROM posts WHERE id = 1 AND created_at = 1798030378294);
