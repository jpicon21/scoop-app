-- Friends (worker/friends.ts): added by username on the Account page. Mutual, with no request to accept: adding
-- someone makes you friends both ways (a row each way), and removing them removes both (every score on a friends
-- board is already on the public leaderboard).
CREATE TABLE IF NOT EXISTS friends (
  player_id TEXT NOT NULL REFERENCES players(id),
  friend_id TEXT NOT NULL REFERENCES players(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (player_id, friend_id),
  CHECK (player_id != friend_id)
);
CREATE INDEX IF NOT EXISTS friends_friend ON friends (friend_id);
