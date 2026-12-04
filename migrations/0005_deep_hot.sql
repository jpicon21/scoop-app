-- What's Hot from the full day of Wikipedia views (the nightly job). Each category's match keys are stored
-- in buckets by their first two characters, so judging a guess reads one small row. `data` is a JSON
-- array of [key, rank, name, views], best rank first. Older days are pruned when a new edition lands.
CREATE TABLE IF NOT EXISTS hot_keys (
  date TEXT NOT NULL,
  cat TEXT NOT NULL,
  b TEXT NOT NULL,
  data TEXT NOT NULL,
  PRIMARY KEY (date, cat, b)
) WITHOUT ROWID;

-- The server's match for each What's Hot answer, so another device can rebuild the run without the lists.
ALTER TABLE runs ADD COLUMN hits TEXT;
