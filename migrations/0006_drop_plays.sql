-- The old anonymous results table (before players and scored runs). Nothing has written to it since
-- migration 0002, and it was empty in production when dropped.
DROP TABLE IF EXISTS plays;
