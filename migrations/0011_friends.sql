-- Friends (worker/friends.ts): made by opening a player's friend link. Mutual, with no request to accept: opening
-- it makes the two friends both ways (a row each way), and removing removes both (every score on a friends
-- board is already on the public leaderboard).
CREATE TABLE IF NOT EXISTS friends (
  player_id TEXT NOT NULL REFERENCES players(id),
  friend_id TEXT NOT NULL REFERENCES players(id),
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (player_id, friend_id),
  CHECK (player_id != friend_id)
);
CREATE INDEX IF NOT EXISTS friends_friend ON friends (friend_id);

-- Each player's friend link is /friend/<friend_code>: a random code, made the first time they look at their link.
-- Opening it (signed in) is what makes two players friends, so it can't be guessed from a username.
ALTER TABLE players ADD COLUMN friend_code TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS players_friend_code ON players (friend_code);
