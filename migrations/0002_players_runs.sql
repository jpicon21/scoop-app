-- Players pick a unique username on first visit. The browser keeps a random token;
-- only its SHA-256 hash is stored here.
CREATE TABLE IF NOT EXISTS players (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL,                 -- as typed, for display
  username_key TEXT NOT NULL UNIQUE,      -- lowercased: usernames are unique ignoring case
  token_hash TEXT NOT NULL UNIQUE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);

-- One scored run per player per section per day. Streak and points are computed by the
-- Worker replaying `answers` against the edition, never taken from the client.
CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('hot','pulse','spike')),
  player_id TEXT NOT NULL REFERENCES players(id),
  streak INTEGER NOT NULL CHECK (streak >= 0),
  points INTEGER NOT NULL CHECK (points >= 0),
  ended TEXT NOT NULL CHECK (ended IN ('miss','timeout','clear','quit')),
  answers TEXT NOT NULL,                  -- JSON array of the raw answers
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (date, mode, player_id)
);
CREATE INDEX IF NOT EXISTS runs_date_mode ON runs (date, mode);
CREATE INDEX IF NOT EXISTS runs_player ON runs (player_id);
