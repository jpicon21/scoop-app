-- Sessions: one player can be signed in on several devices (each gets its own token).
-- players.token_hash stays as the first device's token for compatibility, but auth reads sessions.
CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  player_id TEXT NOT NULL REFERENCES players(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  last_seen TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS sessions_player ON sessions (player_id);
INSERT OR IGNORE INTO sessions (token_hash, player_id, created_at) SELECT token_hash, id, created_at FROM players;

-- Optional Google sign-in, so a player's runs and daily streak follow them across devices.
ALTER TABLE players ADD COLUMN google_sub TEXT;
ALTER TABLE players ADD COLUMN email TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS players_google_sub ON players (google_sub) WHERE google_sub IS NOT NULL;
