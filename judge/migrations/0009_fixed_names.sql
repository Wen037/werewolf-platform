-- People pick their name once. After that only an admin can change it.
ALTER TABLE accounts ADD COLUMN named INTEGER NOT NULL DEFAULT 0 CHECK (named IN (0, 1));
-- Everyone so far could already change theirs, except where the name is empty or still the one the server made up.
UPDATE accounts SET named = 1 WHERE name <> '' AND name NOT GLOB '玩家[0-9][0-9][0-9][0-9]';
