-- Small profile pictures. Rooms and reviews keep pointing at them, so an old one stays when its owner picks another.
CREATE TABLE pictures (
  id TEXT PRIMARY KEY,
  -- Null for a picture that came from Google.
  account_id INTEGER REFERENCES accounts(id),
  type TEXT NOT NULL CHECK (type IN ('image/jpeg', 'image/png', 'image/webp')),
  bytes BLOB NOT NULL CHECK (length(bytes) <= 200000),
  created_at INTEGER NOT NULL
);
CREATE INDEX pictures_by_account ON pictures(account_id, created_at);

-- The avatar made from the newest Google picture. Null until the first sign-in with Google that has one.
ALTER TABLE accounts ADD COLUMN google_avatar TEXT;
