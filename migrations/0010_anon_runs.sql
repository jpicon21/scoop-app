-- Sections filed without a byline, for the day's averages and "Top N%" only (never the leaderboard). Scored by the
-- Worker the same way as `runs`. `sid` is a random id the browser makes for each day (nothing else about the
-- player is kept); it stops one browser counting twice, and lets the run move to a byline made later.
CREATE TABLE anon_runs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  date TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('hot','pulse','spike')),
  sid TEXT NOT NULL,
  streak INTEGER NOT NULL CHECK (streak >= 0),
  correct INTEGER NOT NULL DEFAULT 0,
  points INTEGER NOT NULL CHECK (points >= 0),
  ended TEXT NOT NULL CHECK (ended IN ('miss','timeout','clear','quit')),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (date, mode, sid)
);
CREATE INDEX anon_runs_date ON anon_runs (date);
