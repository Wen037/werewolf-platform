CREATE TABLE accounts (
  id INTEGER PRIMARY KEY,
  google_id TEXT UNIQUE,
  name TEXT NOT NULL,
  avatar TEXT NOT NULL,
  is_admin INTEGER NOT NULL DEFAULT 0 CHECK (is_admin IN (0, 1)),
  banned_at INTEGER,
  created_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  hash TEXT PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  expires_at INTEGER NOT NULL
);
CREATE INDEX sessions_by_account ON sessions(account_id);

CREATE TABLE games (
  -- crypto.randomUUID(). Also the review link, so it must stay impossible to guess.
  id TEXT PRIMARY KEY,
  room_code TEXT NOT NULL,
  host_account_id INTEGER NOT NULL REFERENCES accounts(id),
  board_id TEXT NOT NULL,
  board_config TEXT NOT NULL CHECK (json_valid(board_config)),
  engine_version TEXT NOT NULL,
  winner TEXT NOT NULL,
  last_day INTEGER NOT NULL,
  started_at INTEGER NOT NULL,
  ended_at INTEGER NOT NULL
);

CREATE TABLE game_players (
  game_id TEXT NOT NULL REFERENCES games(id),
  seat INTEGER NOT NULL,
  account_id INTEGER REFERENCES accounts(id),
  name TEXT NOT NULL,
  avatar TEXT NOT NULL,
  won INTEGER NOT NULL CHECK (won IN (0, 1)),
  score REAL NOT NULL,
  is_mvp INTEGER NOT NULL CHECK (is_mvp IN (0, 1)),
  PRIMARY KEY (game_id, seat),
  UNIQUE (account_id, game_id)
);

CREATE TABLE game_cards (
  game_id TEXT NOT NULL,
  seat INTEGER NOT NULL,
  card_no INTEGER NOT NULL CHECK (card_no IN (1, 2)),
  role_id TEXT NOT NULL,
  copied INTEGER NOT NULL DEFAULT 0 CHECK (copied IN (0, 1)),
  PRIMARY KEY (game_id, seat, card_no),
  FOREIGN KEY (game_id, seat) REFERENCES game_players(game_id, seat)
);

CREATE TABLE score_items (
  game_id TEXT NOT NULL,
  seat INTEGER NOT NULL,
  item_no INTEGER NOT NULL,
  item TEXT NOT NULL,
  points REAL NOT NULL,
  target_seat INTEGER,
  night INTEGER,
  day INTEGER,
  PRIMARY KEY (game_id, seat, item_no),
  FOREIGN KEY (game_id, seat) REFERENCES game_players(game_id, seat)
);

CREATE TABLE game_likes (
  game_id TEXT NOT NULL,
  from_seat INTEGER NOT NULL,
  to_seat INTEGER NOT NULL,
  PRIMARY KEY (game_id, from_seat, to_seat),
  CHECK (from_seat <> to_seat),
  FOREIGN KEY (game_id, from_seat) REFERENCES game_players(game_id, seat),
  FOREIGN KEY (game_id, to_seat) REFERENCES game_players(game_id, seat)
);

CREATE TABLE game_reviews (
  game_id TEXT PRIMARY KEY REFERENCES games(id),
  events TEXT NOT NULL CHECK (json_valid(events))
);

CREATE TABLE players_in_game (
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  game_id TEXT NOT NULL,
  expires_at INTEGER NOT NULL,
  PRIMARY KEY (account_id, game_id)
);

CREATE TABLE posts (
  id INTEGER PRIMARY KEY,
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  category TEXT NOT NULL CHECK (category IN ('review', 'rules', 'meetup', 'board', 'chat')),
  title TEXT NOT NULL CHECK (length(title) BETWEEN 1 AND 40),
  body TEXT NOT NULL,
  game_id TEXT REFERENCES games(id),
  like_count INTEGER NOT NULL DEFAULT 0,
  comment_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX posts_newest ON posts(created_at) WHERE deleted_at IS NULL;
CREATE INDEX posts_most_liked ON posts(like_count) WHERE deleted_at IS NULL;

CREATE TABLE comments (
  id INTEGER PRIMARY KEY,
  post_id INTEGER NOT NULL REFERENCES posts(id),
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  reply_to_id INTEGER REFERENCES comments(id),
  body TEXT NOT NULL CHECK (length(body) BETWEEN 1 AND 500),
  like_count INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX comments_by_post ON comments(post_id);

CREATE TABLE post_likes (
  post_id INTEGER NOT NULL REFERENCES posts(id),
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  PRIMARY KEY (post_id, account_id)
);

CREATE TABLE comment_likes (
  comment_id INTEGER NOT NULL REFERENCES comments(id),
  account_id INTEGER NOT NULL REFERENCES accounts(id),
  PRIMARY KEY (comment_id, account_id)
);
