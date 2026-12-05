// Today's board: one edition only (defaults to the newest), so you have to play today to be on it.
// Points add up across the board's sections; a perfect edition (all three sections at the cap)
// adds the Front Page bonus, which can only happen on the all-sections board.
//   board=hot|pulse  one game      board=edition  both games together
// Only the current games count: runs of a retired one (Spike Watch, until Dec 5, 2026) stay stored but are left out.
//   sort=points (ties broken by streak) | streak (ties broken by points)
// Every row also carries the player's three section scores with their rank in each section, and their total with its rank.
import { MODE_IDS, type Board, type Distribution, type GameScore, type LeaderboardResponse, type LeaderRow, type Mode, type Sort, type StatsResponse } from '../shared/types';
import { PERFECT_BONUS } from '../shared/game';
import { DATE, error, json, type Env } from './http';
import { authPlayer } from './players';
import { memo } from './memo';
import { releasedDate } from '../shared/day';

const LIMIT = 100;
/** How many of a player's runs that day were cleared (every question right). */
export const PERFECT_SQL = "SUM(ended = 'clear')";
/** The games that count: `WHERE ${GAMES_SQL}` leaves out runs of a retired one. */
export const GAMES_SQL = `mode IN (${MODE_IDS.map((m) => `'${m}'`).join(', ')})`;
/** Every game cleared on the same day: the Front Page bonus. */
const ALL_CLEAR = `${PERFECT_SQL} = ${MODE_IDS.length}`;

export async function leaderboard(req: Request, url: URL, env: Env) {
  const q = url.searchParams;
  const board = (q.get('board') || 'edition') as Board;
  const sort = (q.get('sort') || 'points') as Sort;
  if (!(board === 'edition' || MODE_IDS.includes(board as Mode)) || !['points', 'streak'].includes(sort)) {
    return error(400, 'bad leaderboard params');
  }
  let date = q.get('date');
  if (date && !DATE.test(date)) return error(400, 'bad date');
  const live = releasedDate();
  date ||= await memo(`edition:newest-date:${live}`, 60e3, async () => (await env.DB.prepare('SELECT MAX(date) AS d FROM editions WHERE date <= ?').bind(live).first<{ d: string | null }>())?.d ?? null);
  if (!date) return json({ date, board, sort, players: 0, rows: [], me: null } satisfies LeaderboardResponse);

  const order = sort === 'points' ? 'points DESC, streak DESC' : 'streak DESC, points DESC';
  // ?1 = date, ?2 = board
  const ranked = `
    WITH g AS (
      SELECT player_id, mode, points, correct, streak, ended,
        RANK() OVER (PARTITION BY mode ORDER BY points DESC, streak DESC) AS mrank,
        COUNT(*) OVER (PARTITION BY mode) AS mplayers
      FROM runs WHERE date = ?1 AND ${GAMES_SQL}
    ), games AS (
      SELECT player_id, json_group_array(json_object('m', mode, 'p', points, 'c', correct, 's', streak, 'r', mrank, 'n', mplayers)) AS games
      FROM g GROUP BY player_id
    ), b AS (
      SELECT player_id, MAX(streak) AS streak, SUM(correct) AS correct,
        SUM(points) + CASE WHEN ${ALL_CLEAR} THEN ${PERFECT_BONUS} ELSE 0 END AS points
      FROM g WHERE ?2 = 'edition' OR mode = ?2 GROUP BY player_id
    ), t AS (
      SELECT player_id, MAX(streak) AS tstreak, SUM(points) + CASE WHEN ${ALL_CLEAR} THEN ${PERFECT_BONUS} ELSE 0 END AS tpoints
      FROM g GROUP BY player_id
    ), tr AS (
      SELECT player_id, tpoints, RANK() OVER (ORDER BY tpoints DESC, tstreak DESC) AS trank, COUNT(*) OVER () AS tplayers FROM t
    )
    SELECT b.*, games.games, tr.tpoints, tr.trank, tr.tplayers, p.username, RANK() OVER (ORDER BY ${order}) AS rank, COUNT(*) OVER () AS players
    FROM b JOIN games USING (player_id) JOIN tr USING (player_id) JOIN players p ON p.id = b.player_id`;

  type Raw = { player_id: string; players: number; rank: number; username: string; points: number; streak: number; correct: number; games: string; tpoints: number; trank: number; tplayers: number };
  // The top 100 is the same for everyone: shared for a few seconds. Your own row is read fresh (unless you're
  // in that top 100), so a run you just filed shows up in "You're #N" straight away.
  const day = date;
  const [player, rows] = await Promise.all([
    authPlayer(req, env),
    memo(`board:${day}:${board}:${sort}`, 15e3, async () =>
      (await env.DB.prepare(`${ranked} ORDER BY rank, p.username_key LIMIT ${LIMIT}`).bind(day, board).all<Raw>()).results),
  ]);
  const mine = player && (rows.find((r) => r.player_id === player.id)
    ?? await env.DB.prepare(`SELECT * FROM (${ranked}) WHERE player_id = ?3`).bind(day, board, player.id).first<Raw>());

  const clean = (r: Raw): LeaderRow => {
    const games: LeaderRow['games'] = {};
    for (const x of JSON.parse(r.games) as { m: Mode; p: number; c: number; s: number; r: number; n: number }[]) {
      games[x.m] = { points: x.p, right: x.c, streak: x.s, rank: x.r, players: x.n } satisfies GameScore;
    }
    return { rank: r.rank, username: r.username, points: r.points, streak: r.streak, right: r.correct, games, total: { points: r.tpoints, rank: r.trank, players: r.tplayers } };
  };
  return json({
    date, board, sort,
    players: Math.max(rows[0]?.players ?? 0, mine ? mine.players : 0),
    rows: rows.map(clean),
    me: mine ? clean(mine) : null,
  } satisfies LeaderboardResponse, { headers: { 'cache-control': 'private, no-cache' } });
}

/** Score distributions for one day (for the "better than X% of today's players" curve). */
export async function stats(date: string, env: Env) {
  if (!DATE.test(date)) return error(400, 'bad date');
  // The same for everyone, so shared for a few seconds.
  return json(await memo(`stats:${date}`, 15e3, () => dayStats(date, env)), { headers: { 'cache-control': 'no-cache' } });
}

async function dayStats(date: string, env: Env): Promise<StatsResponse> {
  const BIN = 20;
  // Everyone who played: bylines' runs and the anonymous ones (each browser's day counts as one player).
  const ALL = `SELECT player_id AS who, mode, points, correct, ended FROM runs WHERE date = ?1 AND ${GAMES_SQL}
    UNION ALL SELECT 'anon:' || sid, mode, points, correct, ended FROM anon_runs WHERE date = ?1 AND ${GAMES_SQL}`;
  const [modes, edition] = await env.DB.batch<{ mode?: Mode; b: number; n: number; pts: number; ans: number }>([
    // BIN is inlined: a bound number arrives as REAL in D1, which would turn this into float division.
    env.DB.prepare(`WITH a AS (${ALL}) SELECT mode, points / ${BIN} AS b, COUNT(*) AS n, SUM(points) AS pts, SUM(correct) AS ans FROM a GROUP BY mode, b`).bind(date),
    env.DB.prepare(`WITH a AS (${ALL}), p AS (
        SELECT who, SUM(points) + CASE WHEN ${ALL_CLEAR} THEN ${PERFECT_BONUS} ELSE 0 END AS pts, SUM(correct) AS ans
        FROM a GROUP BY who
      ) SELECT pts / ${BIN} AS b, COUNT(*) AS n, SUM(pts) AS pts, SUM(ans) AS ans FROM p GROUP BY b`).bind(date),
  ]);
  const dist = (rows: { b: number; n: number; pts: number; ans: number }[]): Distribution => {
    const bins: number[] = [];
    for (const r of rows) { const b = Math.floor(r.b); while (bins.length <= b) bins.push(0); bins[b] += r.n; }
    const sum = (k: 'n' | 'pts' | 'ans') => rows.reduce((s, r) => s + (r[k] ?? 0), 0);
    return { players: sum('n'), bins, points: sum('pts'), answers: sum('ans') };
  };
  const out: StatsResponse = { date, binSize: BIN, modes: {}, edition: dist(edition.results) };
  for (const m of MODE_IDS) {
    const rows = modes.results.filter((r) => r.mode === m);
    if (rows.length) out.modes[m] = dist(rows);
  }
  return out;
}
