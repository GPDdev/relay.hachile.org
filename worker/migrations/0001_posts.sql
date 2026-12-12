CREATE TABLE posts (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  id TEXT NOT NULL UNIQUE,
  token_hash TEXT NOT NULL,
  title TEXT NOT NULL,
  topic TEXT NOT NULL,
  stage TEXT NOT NULL,
  major TEXT NOT NULL,
  course TEXT NOT NULL,
  year TEXT NOT NULL,
  author TEXT NOT NULL,
  body TEXT NOT NULL,
  parent TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'published', 'declined', 'withdrawn')),
  created INTEGER NOT NULL DEFAULT (unixepoch())
);

CREATE INDEX posts_by_status ON posts(status, seq);
