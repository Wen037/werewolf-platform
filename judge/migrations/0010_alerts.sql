-- When the admins were last told about something, so that they hear of it once a day.
CREATE TABLE alerts (
  name TEXT PRIMARY KEY,
  sent_at INTEGER NOT NULL
);
CREATE INDEX email_codes_by_time ON email_codes(created_at);
