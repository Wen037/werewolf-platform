-- Only an address that its owner has proved, by a code or by Google.
ALTER TABLE accounts ADD COLUMN email TEXT;
CREATE UNIQUE INDEX accounts_by_email ON accounts(email);

-- One row for each code sent. Kept for a day, for the limits on how many can be sent.
CREATE TABLE email_codes (
  -- The browser that asked holds the token, so nobody else can try the code.
  token_hash TEXT PRIMARY KEY,
  email TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  tries_left INTEGER NOT NULL,
  created_at INTEGER NOT NULL
);
CREATE INDEX email_codes_by_email ON email_codes(email, created_at);
CREATE INDEX email_codes_by_ip ON email_codes(ip_hash, created_at);
