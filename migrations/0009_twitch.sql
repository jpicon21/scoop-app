-- Twitch, for What's Hot's "Name a Twitch streamer" (worker/twitch.ts): the channels live each hour, as JSON
-- [[login, display name, viewers], ...] keyed by the snapshot's time ("2026-12-04T05:15Z"); kept a few days.
CREATE TABLE twitch_snaps (at TEXT PRIMARY KEY, data TEXT NOT NULL);
-- The Twitch app access token, reused until a day before it runs out (one row).
CREATE TABLE twitch_token (id INTEGER PRIMARY KEY CHECK (id = 1), token TEXT NOT NULL, expires INTEGER NOT NULL);
