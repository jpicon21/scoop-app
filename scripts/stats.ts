// Who played and how they did, per day: players with a byline and without (anonymous, `anon_runs`), and each
// section's average score. Read-only.
//   npx tsx scripts/stats.ts                  production, the last 7 editions
//   npx tsx scripts/stats.ts --days 30        more days
//   npx tsx scripts/stats.ts --local          the local database
import { execFileSync } from 'node:child_process';
import { PERFECT_BONUS } from '../shared/game';
import { MODE_IDS, type Mode } from '../shared/types';

const args = process.argv.slice(2);
const where = args.includes('--local') ? '--local' : '--remote';
const days = Math.max(1, Math.min(365, Number(args[args.indexOf('--days') + 1]) || 7));

function d1<T>(sql: string): T[] {
  const out = execFileSync('npx', ['wrangler', 'd1', 'execute', 'scoop-db', where, '--json', '--command', sql], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024, stdio: ['ignore', 'pipe', 'inherit'] });
  return (JSON.parse(out) as { results: T[] }[]).flatMap((r) => r.results);
}

// One row per player per section: bylines' runs and anonymous ones (each anonymous id's day is one player). Only the
// current games: a retired one's runs (Spike Watch) count nowhere.
interface Run { date: string; who: string; anon: number; mode: Mode; points: number; correct: number; ended: string }
const games = `mode IN (${MODE_IDS.map((m) => `'${m}'`).join(', ')})`;
const runs = d1<Run>(`WITH d AS (SELECT date FROM editions ORDER BY date DESC LIMIT ${days})
  SELECT date, player_id AS who, 0 AS anon, mode, points, correct, ended FROM runs WHERE date IN (SELECT date FROM d) AND ${games}
  UNION ALL SELECT date, sid, 1, mode, points, correct, ended FROM anon_runs WHERE date IN (SELECT date FROM d) AND ${games}`);

const avg = (xs: number[]) => (xs.length ? Math.round(xs.reduce((s, x) => s + x, 0) / xs.length) : null);
const cell = (xs: number[]) => (xs.length ? `${avg(xs)} (${xs.length})` : '—');

const byDate = new Map<string, Run[]>();
for (const r of runs) byDate.set(r.date, [...(byDate.get(r.date) ?? []), r]);

const rows = [...byDate.keys()].sort().reverse().map((date) => {
  const day = byDate.get(date)!;
  const players = new Map<string, Run[]>();
  for (const r of day) players.set(r.who, [...(players.get(r.who) ?? []), r]);
  const all = [...players.values()];
  const total = (rs: Run[]) => rs.reduce((s, r) => s + r.points, 0) + (rs.filter((r) => r.ended === 'clear').length === MODE_IDS.length ? PERFECT_BONUS : 0);
  const totals = all.map(total);
  const byMode = (m: Mode) => day.filter((r) => r.mode === m).map((r) => r.points);
  return {
    date,
    players: all.length,
    bylines: all.filter((rs) => !rs[0].anon).length,
    anonymous: all.filter((rs) => rs[0].anon).length,
    'played both': all.filter((rs) => rs.length === MODE_IDS.length).length,
    ...Object.fromEntries(MODE_IDS.map((m) => [m, cell(byMode(m))])),
    'avg total': avg(totals) ?? '—',
    'total: byline / anon': `${avg(all.filter((rs) => !rs[0].anon).map(total)) ?? '—'} / ${avg(all.filter((rs) => rs[0].anon).map(total)) ?? '—'}`,
  };
});

if (!rows.length) console.log('No runs in the last', days, 'editions.');
else {
  console.log(`Last ${days} editions (${where === '--remote' ? 'production' : 'local'}). Section columns: average points (players).`);
  console.table(rows);
}
