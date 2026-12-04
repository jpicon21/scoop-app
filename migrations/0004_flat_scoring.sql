-- Flat scoring: a miss no longer ends a run, so "longest streak" and "how many were right"
-- are different numbers. `streak` stays the longest run in a row; `correct` is the total right.
-- Older runs stopped at the first miss, so for them the two are the same.
ALTER TABLE runs ADD COLUMN correct INTEGER NOT NULL DEFAULT 0 CHECK (correct >= 0);
UPDATE runs SET correct = streak;
