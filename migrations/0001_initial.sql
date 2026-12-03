-- Editions and the original anonymous plays table (already applied to scoop-db by hand).
CREATE TABLE IF NOT EXISTS editions (
  date TEXT PRIMARY KEY,           -- day the views are from, YYYY-MM-DD (UTC)
  data TEXT NOT NULL,              -- edition JSON
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS plays (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('hot','pulse','spike')),
  pages INTEGER NOT NULL CHECK (pages >= 0),
  device TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (date, mode, device)
);
CREATE INDEX IF NOT EXISTS plays_date_mode ON plays (date, mode);
