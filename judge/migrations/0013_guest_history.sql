-- Who was signed in during a game in guest_reviews, so that they find it among their past games. Goes together with the game.
CREATE TABLE guest_review_players (
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  review_id TEXT NOT NULL REFERENCES guest_reviews(id) ON DELETE CASCADE,
  seat INTEGER NOT NULL,
  PRIMARY KEY (account_id, review_id)
);
CREATE INDEX guest_review_players_by_review ON guest_review_players(review_id);
CREATE INDEX games_by_host ON games(host_account_id, ended_at);
