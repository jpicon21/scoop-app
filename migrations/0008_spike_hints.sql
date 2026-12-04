-- Spike hints: how many each question used (JSON array, same order as answers), or NULL when none were taken.
-- Points are stored after the hints' cost; this keeps the counts so another device can rebuild the same log.
ALTER TABLE runs ADD COLUMN hints TEXT;
