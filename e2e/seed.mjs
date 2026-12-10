// Prints the SQL that publishes the built-in sample edition, for the browser tests' database (e2e/server.sh).
import { readFileSync } from 'node:fs';

import { releasedDate } from '../shared/day.ts';

// Dated as the day that's live now: an older newest edition means "no new edition today" (src/routes/index.tsx).
const edition = { ...JSON.parse(readFileSync(new URL('../src/lib/sample-edition.json', import.meta.url), 'utf8')), date: releasedDate() };
const q = (s) => `'${s.replace(/'/g, "''")}'`;
console.log(`INSERT INTO editions (date, data, created_at) VALUES (${q(edition.date)}, ${q(JSON.stringify(edition))}, datetime('now'));`);
