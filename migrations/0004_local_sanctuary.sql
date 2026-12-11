CREATE TABLE sanctuary_sessions (
  id TEXT PRIMARY KEY,
  expires_at INTEGER NOT NULL,
  last_seen INTEGER NOT NULL
);

CREATE TABLE sanctuary_login_limit (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  window_start INTEGER NOT NULL,
  attempts INTEGER NOT NULL
);
