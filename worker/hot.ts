// What's Hot on deep editions: the category lists are too long to ship, so the server judges guesses.
// It also takes the nightly job's uploads (lists and the edition) behind ADMIN_TOKEN.
import type { Edition, HotKey, HotMatch } from '../shared/types';
import { hotStart, keyBucket, matchKeys } from '../shared/game';
import { norm } from '../shared/format';
import { DATE, error, isAdmin, json, type Env } from './http';
import { forget, memo } from './memo';
import { releasedDate } from '../shared/day';

const CAT = /^[a-z][a-zA-Z]{1,15}$/; // camelCase: newsBiz, newsStar
/** Days of key buckets to keep. Only the two newest editions take runs; the rest is slack. */
const KEEP_DAYS = 4;

/** The best match for a guess in a category on a day, or null. */
export async function findHot(env: Env, date: string, cat: string, input: string): Promise<HotMatch | null> {
  const q = norm(input);
  if (!q) return null;
  const b = keyBucket(q);
  // A day's buckets only change if the nightly job re-uploads them (which clears this isolate's copies).
  const bucket = await memo(`hot:${date}:${cat}:${b}`, 10 * 60e3, async () => {
    const row = await env.DB.prepare('SELECT data FROM hot_keys WHERE date = ? AND cat = ? AND b = ?').bind(date, cat, b).first<{ data: string }>();
    return row ? (JSON.parse(row.data) as HotKey[]) : null;
  });
  return bucket ? matchKeys(bucket, q) : null;
}

/**
 * GET /api/hot/list?date=&cat= : a category's whole list on a day, for the app to search: "Did you mean" for part of
 * a name or a typo in its first letters (which the bucketed check can't see), and every answer in the review. The
 * key buckets as stored, joined without parsing them (light on CPU): [[[key, rank, name, views], ...], ...].
 */
export async function hotList(url: URL, env: Env) {
  const date = url.searchParams.get('date') ?? '', cat = url.searchParams.get('cat') ?? '';
  if (!DATE.test(date) || !CAT.test(cat)) return error(400, 'bad list');
  if (date > releasedDate()) return error(404, 'not out yet'); // no peeking at a day before 3:30 AM Eastern
  // Cleared with the category's buckets when the nightly job re-uploads them (the `hot:date:cat:` prefix).
  const body = await memo(`hot:${date}:${cat}:list`, 10 * 60e3, async () => {
    const { results } = await env.DB.prepare('SELECT data FROM hot_keys WHERE date = ? AND cat = ?').bind(date, cat).all<{ data: string }>();
    return results.length ? `[${results.map((r) => r.data).join(',')}]` : null;
  });
  if (!body) return error(404, 'no list');
  return new Response(body, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
}

/** GET /api/hot/check?date=&cat=&q= : how a guess would be judged. */
export async function checkHot(url: URL, env: Env) {
  const date = url.searchParams.get('date') ?? '', cat = url.searchParams.get('cat') ?? '', q = url.searchParams.get('q') ?? '';
  if (!DATE.test(date) || !CAT.test(cat) || q.length > 120) return error(400, 'bad check');
  if (date > releasedDate()) return error(404, 'not out yet');
  return json({ match: await findHot(env, date, cat, q) }, { headers: { 'cache-control': 'public, max-age=3600' } });
}

/** A run's What's Hot answers, matched in order (null for a miss or a timeout). One read per distinct guess. */
export async function resolveHot(env: Env, edition: Edition, answers: string[]): Promise<(HotMatch | null)[]> {
  const { order } = hotStart(edition);
  const memo = new Map<string, Promise<HotMatch | null>>();
  return Promise.all(answers.map((a, i) => {
    if (!a || !order.length) return null;
    const cat = order[i % order.length], k = `${cat}\u0000${a}`;
    // kept with the run, so without the typo's key (only "Did you mean" uses it)
    if (!memo.has(k)) memo.set(k, findHot(env, edition.date, cat, a).then((m) => m && { n: m.n, v: m.v, rank: m.rank, exact: m.exact }));
    return memo.get(k)!;
  }));
}


/**
 * PUT /api/admin/hot/:date/:cat : a category's key buckets, one per line as "<bucket>\t<json>". Replaces
 * the category for that day. Split on lines rather than parsed whole, to stay light on CPU.
 */
export async function putHot(req: Request, env: Env, date: string, cat: string) {
  if (!(await isAdmin(req, env))) return error(401, 'unauthorized');
  if (!DATE.test(date) || !CAT.test(cat)) return error(400, 'bad path');
  const rows = (await req.text()).split('\n').filter(Boolean).map((l) => { const t = l.indexOf('\t'); return [l.slice(0, t), l.slice(t + 1)] as const; });
  if (!rows.length || rows.some(([b, d]) => !b || b.length > 2 || !d.startsWith('['))) return error(400, 'bad buckets');
  // 100 bound parameters per statement: 2 per row.
  const stmts = [env.DB.prepare('DELETE FROM hot_keys WHERE date = ? AND cat = ?').bind(date, cat)];
  for (let i = 0; i < rows.length; i += 48) {
    const chunk = rows.slice(i, i + 48);
    stmts.push(env.DB.prepare(`INSERT INTO hot_keys (date, cat, b, data) VALUES ${chunk.map(() => `('${date}', '${cat}', ?, ?)`).join(', ')}`).bind(...chunk.flat()));
  }
  await env.DB.batch(stmts);
  forget(`hot:${date}:${cat}:`);
  return json({ date, cat, buckets: rows.length });
}

/** PUT /api/admin/edition/:date : publishes an edition (upload its categories first). Prunes old key buckets. */
export async function putEdition(req: Request, env: Env, date: string) {
  if (!(await isAdmin(req, env))) return error(401, 'unauthorized');
  if (!DATE.test(date)) return error(400, 'bad date');
  const body = await req.text();
  if (!body.startsWith('{') || !body.includes(`"date":"${date}"`)) return error(400, 'bad edition');
  const cutoff = new Date(Date.parse(`${date}T00:00:00Z`) - KEEP_DAYS * 864e5).toISOString().slice(0, 10);
  await env.DB.batch([
    env.DB.prepare("INSERT OR REPLACE INTO editions (date, data, created_at) VALUES (?, ?, datetime('now'))").bind(date, body),
    env.DB.prepare('DELETE FROM hot_keys WHERE date < ?').bind(cutoff),
  ]);
  forget('edition');
  return json({ date, bytes: body.length });
}

/**
 * GET /api/admin/edition/:date/exists : lets the nightly job skip a day that's already out. `played`: whether anyone
 * has filed a run on it (an edition being played is never swapped).
 */
export async function editionExists(req: Request, env: Env, date: string) {
  if (!(await isAdmin(req, env))) return error(401, 'unauthorized');
  const row = await env.DB.prepare('SELECT data FROM editions WHERE date = ?').bind(date).first<{ data: string }>();
  const played = !!row && !!(await env.DB.prepare('SELECT 1 FROM runs WHERE date = ?1 UNION ALL SELECT 1 FROM anon_runs WHERE date = ?1 LIMIT 1').bind(date).first());
  return json({ exists: !!row, deep: !!row && row.data.includes('"deep":'), played });
}
