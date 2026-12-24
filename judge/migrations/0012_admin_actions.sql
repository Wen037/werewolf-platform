-- What admins did to other people's things, and when they signed in. Rows are never changed, and go after a year.
CREATE TABLE admin_actions (
  id INTEGER PRIMARY KEY,
  admin_id INTEGER NOT NULL REFERENCES accounts(id),
  action TEXT NOT NULL CHECK (action IN ('signIn', 'rename', 'deletePost', 'deleteComment')),
  -- The account, post or comment.
  target_id INTEGER NOT NULL,
  -- The old name. What is deleted keeps its row, so there is nothing to copy.
  before TEXT,
  at INTEGER NOT NULL
);
