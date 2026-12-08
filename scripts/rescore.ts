// Rescore stored runs after a scoring change: replays every run in D1 with today's rules (the same replay the Worker
// does when a run comes in, with its stored What's Hot matches) and lists the ones whose stored score differs. Runs
// of a retired game (Spike Watch) are left as they are: they count nowhere. Nothing is written without --apply. Run
// it after the new rules are deployed, so no run comes in under the old ones afterwards; running it again changes
// nothing.
//   npx tsx scripts/rescore.ts                    local D1, dry run
//   npx tsx scripts/rescore.ts --remote           production, dry run
//   npx tsx scripts/rescore.ts --remote --apply   production, writes the new scores
//   npx tsx scripts/rescore.ts --mode pulse       only that game's runs (when only its rules changed)
import { execFileSync } from 'node:child_process';
import { replay, resolverFromHits } from '../shared/game';
import { MODE_IDS, type Edition, type HotMatch, type Mode } from '../shared/types';

const remote = process.argv.includes('--remote'), apply = process.argv.includes('--apply');
const where = remote ? '--remote' : '--local';
const only = process.argv[process.argv.indexOf('--mode') + 1] as Mode | undefined;
const modes = process.argv.includes('--mode') ? MODE_IDS.filter((m) => m === only) : MODE_IDS;
if (!modes.length) throw new Error(`--mode takes one of: ${MODE_IDS.join(', ')}`);

function d1<T>(sql: string): T[] {
  const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'scoop-db', where, '--json', '--command', sql], { encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, stdio: ['ignore', 'pipe', 'inherit'] });
  return (JSON.parse(out) as { results: T[] }[]).flatMap((r) => r.results);
}

interface Row { id: number; date: string; mode: Mode; streak: number; correct: number; points: number; ended: string; answers: string; hits: string | null }
const runs = d1<Row>(`SELECT id, date, mode, streak, correct, points, ended, answers, hits FROM runs WHERE mode IN (${modes.map((m) => `'${m}'`).join(', ')}) ORDER BY date, id`);
const editions = new Map<string, Edition>();
for (const date of new Set(runs.map((r) => r.date))) {
  const [row] = d1<{ data: string }>(`SELECT data FROM editions WHERE date = '${date.replace(/[^\d-]/g, '')}'`);
  if (row) editions.set(date, JSON.parse(row.data) as Edition);
}

const updates: string[] = [];
let same = 0;
for (const r of runs) {
  const edition = editions.get(r.date);
  if (!edition) { console.log(`run ${r.id} (${r.date} ${r.mode}): no edition, skipped`); continue; }
  const answers = JSON.parse(r.answers) as string[];
  const hits = r.hits ? (JSON.parse(r.hits) as (HotMatch | null)[]) : null;
  let log;
  try { log = replay(edition, r.mode, answers, hits ? resolverFromHits(edition, answers, hits) : undefined); } catch (e) {
    console.log(`run ${r.id} (${r.date} ${r.mode}): doesn't replay (${(e as Error).message}), skipped`);
    continue;
  }
  if (log.points === r.points && log.right === r.correct && log.streak === r.streak && log.end === r.ended) { same++; continue; }
  console.log(`run ${r.id} (${r.date} ${r.mode}): ${r.points} → ${log.points} pts${log.right !== r.correct ? `, ${r.correct} → ${log.right} right` : ''}`);
  // Only if it still holds the score read above, so a run changed in the meantime is left alone.
  updates.push(`UPDATE runs SET points = ${log.points}, correct = ${log.right}, streak = ${log.streak}, ended = '${log.end}' WHERE id = ${r.id} AND points = ${r.points}`);
}

console.log(`\n${runs.length} runs: ${updates.length} to rescore, ${same} unchanged (${remote ? 'production' : 'local'}).`);
if (updates.length && apply) {
  d1(updates.join(';\n'));
  console.log('Written.');
} else if (updates.length) console.log('Dry run: add --apply to write them.');
