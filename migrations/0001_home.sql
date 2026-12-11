CREATE TABLE portfolio (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  content TEXT NOT NULL
);

CREATE TABLE collections (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE entries (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('memory', 'diary', 'note')),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  happened_on TEXT NOT NULL,
  collection_id TEXT REFERENCES collections (id) ON DELETE SET NULL,
  favorite INTEGER NOT NULL DEFAULT 0 CHECK (favorite IN (0, 1)),
  media_type TEXT,
  filename TEXT,
  size INTEGER,
  created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CHECK ((kind = 'memory' AND media_type IS NOT NULL AND filename IS NOT NULL AND size > 0)
      OR (kind <> 'memory' AND media_type IS NULL AND filename IS NULL AND size IS NULL))
);

CREATE INDEX entries_timeline ON entries(happened_on DESC, created_at DESC, id DESC);
CREATE INDEX entries_collection ON entries(collection_id, happened_on DESC);

CREATE TABLE media_deletions (id TEXT PRIMARY KEY);
