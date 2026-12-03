// Standings. Points add up across everything in scope; streak is the longest single run in scope.
//   scope=day  one edition (defaults to the newest)    scope=all  every edition
//   board=hot|pulse|spike  one section                  board=edition  all three sections together
//   sort=points (ties broken by streak) | streak (ties broken by points)
import { MODE_IDS, type Board, type LeaderboardResponse, type LeaderRow, type Mode, type Scope, type Sort } from '../shared/types';
import { DATE, error, json, type Env } from './http';
import { authPlayer } from './players';

const LIMIT = 100;

export async function leaderboard(req: Request, url: URL, env: Env) {
  const q = url.searchParams;
  const scope = (q.get('scope') || 'day') as Scope;
  const board = (q.get('board') || 'edition') as Board;
  const sort = (q.get('sort') || 'points') as Sort;
  if (!['day', 'all'].includes(scope) || !(board === 'edition' || MODE_IDS.includes(board as Mode)) || !['points', 'streak'].includes(sort)) {
    return error(400, 'bad leaderboard params');
  }

  let date: string | null = null;
  if (scope === 'day') {
    date = q.get('date');
    if (date && !DATE.test(date)) return error(400, 'bad date');
    date ||= (await env.DB.prepare('SELECT MAX(date) AS d FROM editions').first<{ d: string | null }>())?.d ?? null;
    if (!date) return json({ scope, date, board, sort, players: 0, rows: [], me: null } satisfies LeaderboardResponse);
  }

  const where: string[] = [], args: unknown[] = [];
  if (date) { where.push('date = ?'); args.push(date); }
  if (board !== 'edition') { where.push('mode = ?'); args.push(board); }
  const order = sort === 'points' ? 'points DESC, streak DESC' : 'streak DESC, points DESC';

  const ranked = `
    WITH agg AS (
      SELECT player_id, SUM(points) AS points, MAX(streak) AS streak, COUNT(DISTINCT date) AS days, COUNT(*) AS runs
      FROM runs ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
      GROUP BY player_id
    )
    SELECT agg.*, p.username, RANK() OVER (ORDER BY ${order}) AS rank, COUNT(*) OVER () AS players
    FROM agg JOIN players p ON p.id = agg.player_id`;

  const player = await authPlayer(req, env);
  const [top, mine] = await env.DB.batch<LeaderRow & { player_id: string; players: number }>([
    env.DB.prepare(`${ranked} ORDER BY rank, p.username_key LIMIT ${LIMIT}`).bind(...args),
    env.DB.prepare(`SELECT * FROM (${ranked}) WHERE player_id = ?`).bind(...args, player?.id ?? ''),
  ]);

  const clean = ({ rank, username, points, streak, days, runs }: LeaderRow): LeaderRow => ({ rank, username, points, streak, days, runs });
  const rows = top.results;
  return json({
    scope, date, board, sort,
    players: rows[0]?.players ?? 0,
    rows: rows.map(clean),
    me: mine.results[0] ? clean(mine.results[0]) : null,
  } satisfies LeaderboardResponse, { headers: { 'cache-control': 'private, max-age=30' } });
}
