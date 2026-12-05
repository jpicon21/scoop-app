// Twitch, for What's Hot's "Name a Twitch streamer". Every hour the cron notes the channels live on Twitch with the
// most viewers (TWITCH_PAGES pages of 100, from Helix's live streams, most watched first), and the nightly job adds a
// day of them up (scripts/twitch.ts) through GET /api/admin/twitch/:date. Needs the TWITCH_CLIENT_ID and
// TWITCH_CLIENT_SECRET secrets (a Twitch app, dev.twitch.tv; deploy.yml copies them from the repository's secrets);
// without them it does nothing.
import { addDays, ymd } from './build';
import { DATE, error, isAdmin, type Env } from './http';

/** Pages of 100 live channels per snapshot: the top 1,000, which reach down to a few hundred viewers. */
export const TWITCH_PAGES = 10;
/** Days of snapshots kept: the nightly job reads yesterday's, and may be rerun for a day or two before. */
const KEEP_DAYS = 4;

/** A channel live when the snapshot was taken: login, display name, viewers. */
export type TwitchLive = [string, string, number];
interface StreamsPage { data?: { user_login: string; user_name: string; viewer_count: number }[]; pagination?: { cursor?: string } }

/** Adds a page of live streams to `into`, once per channel (a channel can show up on two pages as its viewers change). */
export function addStreams(page: StreamsPage, into: TwitchLive[], seen: Set<string>) {
  for (const s of page.data ?? []) {
    if (!s.user_login || seen.has(s.user_login)) continue;
    seen.add(s.user_login);
    into.push([s.user_login, s.user_name || s.user_login, s.viewer_count | 0]);
  }
}

/** The app access token (client credentials), kept in D1 and reused until a day before it runs out. */
async function appToken(env: Env, fresh = false): Promise<string> {
  const now = Date.now();
  if (!fresh) {
    const row = await env.DB.prepare('SELECT token, expires FROM twitch_token WHERE id = 1').first<{ token: string; expires: number }>();
    if (row && row.expires > now + 86400e3) return row.token;
  }
  const r = await fetch('https://id.twitch.tv/oauth2/token', {
    method: 'POST',
    body: new URLSearchParams({ client_id: env.TWITCH_CLIENT_ID!, client_secret: env.TWITCH_CLIENT_SECRET!, grant_type: 'client_credentials' }),
  });
  if (!r.ok) throw new Error(`token: ${r.status}`);
  const j = await r.json<{ access_token: string; expires_in: number }>();
  await env.DB.prepare('INSERT OR REPLACE INTO twitch_token (id, token, expires) VALUES (1, ?, ?)').bind(j.access_token, now + j.expires_in * 1000).run();
  return j.access_token;
}

/** Notes the channels live now (the snapshot is keyed by the cron's time, to the minute) and drops old snapshots. */
export async function snapTwitch(env: Env, at: Date) {
  if (!env.TWITCH_CLIENT_ID || !env.TWITCH_CLIENT_SECRET) return { skipped: 'no Twitch secrets' };
  let token = await appToken(env);
  const live: TwitchLive[] = [], seen = new Set<string>();
  let cursor = '';
  for (let page = 0; page < TWITCH_PAGES; page++) {
    const url = `https://api.twitch.tv/helix/streams?first=100${cursor ? `&after=${encodeURIComponent(cursor)}` : ''}`;
    const get = () => fetch(url, { headers: { 'Client-Id': env.TWITCH_CLIENT_ID!, Authorization: `Bearer ${token}` } });
    let r = await get();
    if (r.status === 401 && page === 0) { token = await appToken(env, true); r = await get(); } // revoked or expired early
    if (!r.ok) { if (live.length) break; throw new Error(`streams: ${r.status}`); }
    const j = await r.json<StreamsPage>();
    addStreams(j, live, seen);
    cursor = j.pagination?.cursor ?? '';
    if (!cursor) break;
  }
  const key = at.toISOString().slice(0, 16) + 'Z';
  await env.DB.batch([
    env.DB.prepare('INSERT OR REPLACE INTO twitch_snaps (at, data) VALUES (?, ?)').bind(key, JSON.stringify(live)),
    env.DB.prepare('DELETE FROM twitch_snaps WHERE at < ?').bind(ymd(addDays(at, -KEEP_DAYS))),
  ]);
  return { at: key, channels: live.length };
}

/** A day's snapshots (UTC), for the nightly job: {"snaps":[{"at":"2026-12-04T05:15Z","live":[[login,name,viewers],...]},...]}. */
export async function twitchDay(req: Request, env: Env, date: string) {
  if (!(await isAdmin(req, env))) return error(401, 'unauthorized');
  if (!DATE.test(date)) return error(400, 'bad date');
  const { results } = await env.DB.prepare('SELECT at, data FROM twitch_snaps WHERE at >= ? AND at < ? ORDER BY at')
    .bind(date, ymd(addDays(new Date(`${date}T00:00:00Z`), 1))).all<{ at: string; data: string }>();
  // The stored JSON goes out as is, unparsed: a day is a few hundred KB.
  const body = `{"snaps":[${results.map((r) => `{"at":${JSON.stringify(r.at)},"live":${r.data}}`).join(',')}]}`;
  return new Response(body, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' } });
}
