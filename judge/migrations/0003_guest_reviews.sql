-- Games without a signed-in host, and test games. They are deleted after a while, see worker/review-store.ts.
CREATE TABLE guest_reviews (
  id TEXT PRIMARY KEY,
  review TEXT NOT NULL,
  ended_at INTEGER NOT NULL
);
CREATE INDEX guest_reviews_oldest ON guest_reviews(ended_at);
