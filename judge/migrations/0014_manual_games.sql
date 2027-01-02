-- Games that the host took over by hand. Everything else about them is in games or in guest_reviews, under the same id.
CREATE TABLE manual_games (
  game_id TEXT PRIMARY KEY,
  -- The day on which the site stopped leading the game, as the players count days.
  day INTEGER NOT NULL,
  -- Who was out by then.
  out_seats TEXT NOT NULL CHECK (json_valid(out_seats)),
  -- Lets the host's phone add to the review without an account.
  key_hash TEXT NOT NULL,
  open_until INTEGER NOT NULL,
  -- What the host added. Kept apart from what the site recorded, which never changes.
  entries TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(entries))
);
