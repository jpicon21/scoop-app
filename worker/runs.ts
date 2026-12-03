// Scored runs. The client sends raw answers; we replay them against the stored edition
// with the same rules the app uses (shared/game.ts) and store the result.
import { MODE_IDS, type Edition, type HistoryDay, type HistoryResponse, type Mode, type MyRun, type RunBody, type RunEnd } from '../shared/types';
import { InvalidRun, replay } from '../shared/game';
import { DATE, error, json, readJson, type Env } from './http';
import { authPlayer } from './players';

const ENDS = new Set<RunEnd>(['miss', 'timeout', 'clear', 'quit']);

export async function submitRun(req: Request, env: Env) {
  const player = await authPlayer(req, env);
  if (!player) return error(401, 'unknown player');

  const b = await readJson<RunBody>(req);
  if (!b || !DATE.test(b.date) || !MODE_IDS.includes(b.mode as Mode) || !ENDS.has(b.end)
    || !Array.isArray(b.answers) || b.answers.length > 500 || !b.answers.every((a) => typeof a === 'string' && a.length <= 120)) {
    return error(400, 'bad run');
  }

  // Only the two newest editions take runs: today's, plus yesterday's for anyone mid-game at rollover.
  const { results } = await env.DB.prepare('SELECT date, data FROM editions ORDER BY date DESC LIMIT 2').all<{ date: string; data: string }>();
  const row = results.find((r) => r.date === b.date);
  if (!row) return error(404, 'edition not open for runs');

  let log;
  try { log = replay(JSON.parse(row.data) as Edition, b.mode, b.answers, b.end); } catch (e) {
    if (e instanceof InvalidRun) return error(400, e.message);
    throw e;
  }

  // First run per player per section per day wins: no replays.
  const ins = await env.DB.prepare(
    'INSERT INTO runs (date, mode, player_id, streak, points, ended, answers) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (date, mode, player_id) DO NOTHING',
  ).bind(b.date, b.mode, player.id, log.streak, log.points, log.end, JSON.stringify(b.answers)).run();

  return json({ recorded: ins.meta.changes > 0, streak: log.streak, points: log.points }, { status: ins.meta.changes > 0 ? 201 : 200 });
}

/** My runs for one day, with raw answers so another device can rebuild the share log. */
export async function myRuns(req: Request, url: URL, env: Env) {
  const player = await authPlayer(req, env);
  if (!player) return error(401, 'unknown player');
  const date = url.searchParams.get('date') || '';
  if (!DATE.test(date)) return error(400, 'bad date');
  const { results } = await env.DB.prepare('SELECT date, mode, streak, points, ended, answers FROM runs WHERE player_id = ? AND date = ?')
    .bind(player.id, date).all<Omit<MyRun, 'answers'> & { answers: string }>();
  return json(results.map((r) => ({ ...r, answers: JSON.parse(r.answers) })) satisfies MyRun[], { headers: { 'cache-control': 'private, no-store' } });
}

/** Every day I've played, newest first, plus my daily streak (consecutive editions with a run). */
export async function history(req: Request, env: Env) {
  const player = await authPlayer(req, env);
  if (!player) return error(401, 'unknown player');
  const [runs, eds] = await env.DB.batch<{ date: string; mode?: Mode; streak?: number; points?: number }>([
    env.DB.prepare('SELECT date, mode, streak, points FROM runs WHERE player_id = ? ORDER BY date DESC').bind(player.id),
    env.DB.prepare('SELECT date FROM editions ORDER BY date DESC'),
  ]);

  const byDate = new Map<string, HistoryDay>();
  let bestStreak = 0, points = 0;
  for (const r of runs.results) {
    const d = byDate.get(r.date) ?? { date: r.date, runs: {}, points: 0, pages: 0 };
    d.runs[r.mode!] = { streak: r.streak!, points: r.points! };
    d.points += r.points!; d.pages += r.streak!;
    byDate.set(r.date, d);
    bestStreak = Math.max(bestStreak, r.streak!); points += r.points!;
  }

  // Daily streak runs over editions (not calendar days), so a missed build never breaks it.
  // Today's edition not played yet doesn't break the current streak either; it just isn't counted.
  const editions = eds.results.map((e) => e.date);
  const played = (d: string) => byDate.has(d);
  let current = 0;
  for (let i = played(editions[0]) ? 0 : 1; i < editions.length && played(editions[i]); i++) current++;
  let best = 0, run = 0;
  for (const d of [...editions].reverse()) { run = played(d) ? run + 1 : 0; best = Math.max(best, run); }

  return json({
    days: [...byDate.values()],
    daily: { current, best },
    totals: { points, days: byDate.size, bestStreak },
  } satisfies HistoryResponse, { headers: { 'cache-control': 'private, no-store' } });
}
