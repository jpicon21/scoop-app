// Prints the SQL that publishes the built-in sample edition, for the browser tests' database (e2e/server.sh).
import { readFileSync } from 'node:fs';

const edition = JSON.parse(readFileSync(new URL('../src/lib/sample-edition.json', import.meta.url), 'utf8'));
const q = (s) => `'${s.replace(/'/g, "''")}'`;
console.log(`INSERT INTO editions (date, data, created_at) VALUES (${q(edition.date)}, ${q(JSON.stringify(edition))}, datetime('now'));`);
