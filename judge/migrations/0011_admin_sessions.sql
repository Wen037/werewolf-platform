-- An admin can delete posts and change names, so a stolen sign-in should not last long. New ones last 7 days already.
UPDATE sessions SET expires_at = min(expires_at, unixepoch() * 1000 + 7 * 86400000)
  WHERE account_id IN (SELECT id FROM accounts WHERE is_admin = 1);
