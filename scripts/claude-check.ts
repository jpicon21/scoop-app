// A quick end-to-end check of the Claude pass (credentials, batch, output format) on a few items.
// Run from the workflow (Actions > Nightly edition > Run workflow > "Claude check") or locally after
// `ant auth login`: npx tsx scripts/claude-check.ts
import { claudePass, type PassCache } from './claude-pass';

const cache: PassCache = {
  ents: {
    a: { c: '', d: 0 }, b: { c: '', d: 0 }, c: { c: '', d: 0 }, d: { c: '', d: 0 }, e: { c: '', d: 0 },
    t1: { c: 'actor', d: 0 }, t2: { c: 'music', d: 0 }, t3: { c: 'tv', d: 0 }, t4: { c: 'sport', d: 0 },
  },
};
const log = (...a: unknown[]) => console.log(...a);
const { changed } = await claudePass(cache, {
  unplaced: [
    { q: 'a', title: 'Severance_(TV_series)' }, { q: 'b', title: 'Lake_Tahoe' }, { q: 'c', title: 'MrBeast' },
    { q: 'd', title: 'Shohei_Ohtani' }, { q: 'e', title: 'Super_Bowl_LX' },
  ],
  tops: {
    actor: [{ q: 't1', n: 'Leonardo DiCaprio' }], music: [{ q: 't2', n: 'Taylor Swift' }],
    tv: [{ q: 't3', n: 'Game of Thrones' }], sport: [{ q: 't4', n: 'LeBron James' }],
  },
}, { today: 1, waitMinutes: 30, log });

console.log('\nchanged:', changed, cache.pending ? `(still pending: ${cache.pending.id})` : '');
for (const [q, e] of Object.entries(cache.ents)) console.log(q.padEnd(3), e.x ? `sorted as ${e.x}` : e.m != null ? 'sorted as none' : '', e.k ? `nicknames: ${e.k.join(', ')}` : '');
if (!changed && !cache.pending) process.exit(1);
