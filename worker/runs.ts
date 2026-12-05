// Scored runs. The client sends raw answers; we replay them against the stored edition
// with the same rules the app uses (shared/game.ts) and store the result.
import { AID_RE, MODE_IDS, type Edition, type HistoryDay, type HistoryResponse, type Mode, type MyRun, type RunBody, type RunEnd } from '../shared/types';
import { InvalidRun, editionBonus, replay, resolverFromHits } from '../shared/game';
import { resolveHot } from './hot';
import { DATE, error, json, readJson, type Env } from './http';
import { authPlayer } from './players';
import { forget, memo } from './memo';
import { releasedDate } from '../shared/day';

/** Reads and scores a run (replayed against the stored edition), or the error to answer with. */
async function scoreRun(req: Request, env: Env) {
  const b = await readJson<RunBody>(req);
  if (!b || !DATE.test(b.date) || !MODE_IDS.includes(b.mode as Mode)
    || !Array.isArray(b.answers) || b.answers.length > 500 || !b.answers.every((a) => typeof a === 'string' && a.length <= 120)
    || (b.hints != null && !Array.isArray(b.hints)) || (b.aid != null && (typeof b.aid !== 'string' || !AID_RE.test(b.aid)))) {
    return error(400, 'bad run');
  }
  // Spike hints (the replay checks their counts and charges for them); none taken is the same as none sent.
  const hints = b.hints?.some((h) => h !== 0) ? b.hints : undefined;

  // Only the two newest editions take runs: today's, plus yesterday's for anyone mid-game at rollover.
  // Only editions that are out (3:15 AM Eastern, shared/day.ts).
  const live = releasedDate(), key = `editions:open:${live}`;
  const open = async () => (await env.DB.prepare('SELECT date, data FROM editions WHERE date <= ? ORDER BY date DESC LIMIT 2').bind(live).all<{ date: string; data: string }>()).results;
  let results = await memo(key, 60e3, open);
  // A day newer than this instance knows of may have just been published: look again rather than turn it away.
  if (!results.some((r) => r.date === b.date) && b.date > (results[0]?.date ?? '')) {
    forget(key);
    results = await memo(key, 60e3, open);
  }
  const row = results.find((r) => r.date === b.date);
  if (!row) return error(404, 'edition not open for runs');

  const edition = JSON.parse(row.data) as Edition;
  // Deep editions: What's Hot guesses are judged against the lists on the server.
  const hits = b.mode === 'hot' && edition.deep ? await resolveHot(env, edition, b.answers) : null;
  try {
    return { b, hits, hints, log: replay(edition, b.mode, b.answers, hits ? resolverFromHits(edition, b.answers, hits) : undefined, hints) };
  } catch (e) {
    if (e instanceof InvalidRun) return error(400, e.message);
    throw e;
  }
}

export async function submitRun(req: Request, env: Env) {
  const player = await authPlayer(req, env);
  if (!player) return error(401, 'unknown player');
  const r = await scoreRun(req, env);
  if (r instanceof Response) return r;
  const { b, hits, hints, log } = r;

  // First run per player per section per day wins: no replays. A run first sent anonymously moves here (no double count).
  const [ins] = await env.DB.batch([
    env.DB.prepare(
      'INSERT INTO runs (date, mode, player_id, streak, correct, points, ended, answers, hits, hints) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT (date, mode, player_id) DO NOTHING',
    ).bind(b.date, b.mode, player.id, log.streak, log.right, log.points, log.end, JSON.stringify(b.answers), hits && JSON.stringify(hits), hints ? JSON.stringify(hints) : null),
    ...(b.aid ? [env.DB.prepare('DELETE FROM anon_runs WHERE date = ? AND mode = ? AND sid = ?').bind(b.date, b.mode, b.aid)] : []),
  ]);

  return json({ recorded: ins.meta.changes > 0, streak: log.streak, points: log.points }, { status: ins.meta.changes > 0 ? 201 : 200 });
}

/** A section filed without a byline: scored the same way, kept only for the day's averages and "Top N%". */
export async function submitAnonRun(req: Request, env: Env) {
  const r = await scoreRun(req, env);
  if (r instanceof Response) return r;
  const { b, log } = r;
  if (!b.aid) return error(400, 'bad run');
  const ins = await env.DB.prepare(
    'INSERT INTO anon_runs (date, mode, sid, streak, correct, points, ended) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT (date, mode, sid) DO NOTHING',
  ).bind(b.date, b.mode, b.aid, log.streak, log.right, log.points, log.end).run();
  return json({ recorded: ins.meta.changes > 0, points: log.points }, { status: ins.meta.changes > 0 ? 201 : 200 });
}

/** My runs for one day, with raw answers so another device can rebuild the share log. */
export async function myRuns(req: Request, url: URL, env: Env) {
  const player = await authPlayer(req, env);
  if (!player) return error(401, 'unknown player');
  const date = url.searchParams.get('date') || '';
  if (!DATE.test(date)) return error(400, 'bad date');
  const { results } = await env.DB.prepare('SELECT date, mode, streak, correct, points, ended, answers, hits, hints FROM runs WHERE player_id = ? AND date = ?')
    .bind(player.id, date).all<Omit<MyRun, 'answers' | 'hits' | 'hints'> & { answers: string; hits: string | null; hints: string | null }>();
  return json(results.map((r) => ({ ...r, answers: JSON.parse(r.answers), hits: r.hits ? JSON.parse(r.hits) : null, hints: r.hints ? JSON.parse(r.hints) : null })) satisfies MyRun[], { headers: { 'cache-control': 'private, no-store' } });
}

/** Every day I've played, newest first, plus my daily streak (consecutive editions with a run). */
export async function history(req: Request, env: Env) {
  const player = await authPlayer(req, env);
  if (!player) return error(401, 'unknown player');
  const [runs, eds] = await env.DB.batch<{ date: string; mode?: Mode; streak?: number; correct?: number; points?: number; ended?: RunEnd }>([
    env.DB.prepare('SELECT date, mode, streak, correct, points, ended FROM runs WHERE player_id = ? ORDER BY date DESC').bind(player.id),
    env.DB.prepare('SELECT date FROM editions WHERE date <= ? ORDER BY date DESC').bind(releasedDate()),
  ]);

  const byDate = new Map<string, HistoryDay>();
  let bestStreak = 0, points = 0;
  for (const r of runs.results) {
    const d = byDate.get(r.date) ?? { date: r.date, runs: {}, points: 0, pages: 0, bonus: 0 };
    d.runs[r.mode!] = { streak: r.streak!, correct: r.correct!, points: r.points!, ended: r.ended! };
    d.points += r.points!; d.pages += r.correct!;
    byDate.set(r.date, d);
    bestStreak = Math.max(bestStreak, r.streak!); points += r.points!;
  }

  for (const d of byDate.values()) {
    d.bonus = editionBonus({ hot: d.runs.hot?.ended, pulse: d.runs.pulse?.ended, spike: d.runs.spike?.ended });
    d.points += d.bonus; points += d.bonus;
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
