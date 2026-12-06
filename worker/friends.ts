// Friends, by link only. Every player has a friend link (/friend/<code>, a random code) to send to people; when
// someone opens it signed in, the two are friends both ways: each on the other's friends list and friends board
// (worker/leaderboard.ts, who=friends). Sending the link is one side's yes and opening it the other's, so there's no
// request to accept, and nobody can be added by someone who only knows their username. Removing a friend takes both
// off. A row each way in `friends`. It shows nothing that isn't on the public leaderboard already.
import type { FriendAddedResponse, FriendInvite, FriendsResponse } from '../shared/types';
import { error, json, readJson, type Env } from './http';
import { authPlayer } from './players';

/** The most friends one player can have. */
export const MAX_FRIENDS = 100;
const CODE_RE = /^[0-9a-f]{16}$/;

/** A player and their friends, as a SQL list of player ids. `me` is the bound parameter holding the player's id. */
export const circleSql = (me: string) => `(SELECT ${me} UNION ALL SELECT friend_id FROM friends WHERE player_id = ${me})`;

/** A player's friend code, made the first time it's asked for. */
async function codeOf(env: Env, id: string): Promise<string> {
  const fresh = [...crypto.getRandomValues(new Uint8Array(8))].map((b) => b.toString(16).padStart(2, '0')).join('');
  // Only if there's none yet, so two requests at once end up with the same one.
  await env.DB.prepare('UPDATE players SET friend_code = ?1 WHERE id = ?2 AND friend_code IS NULL').bind(fresh, id).run();
  return (await env.DB.prepare('SELECT friend_code AS code FROM players WHERE id = ?').bind(id).first<{ code: string }>())!.code;
}

const list = async (env: Env, id: string): Promise<FriendsResponse> => {
  const [friends, code] = await Promise.all([
    env.DB.prepare('SELECT p.username FROM friends f JOIN players p ON p.id = f.friend_id WHERE f.player_id = ? ORDER BY p.username_key').bind(id).all<{ username: string }>(),
    codeOf(env, id),
  ]);
  return { friends: friends.results.map((r) => r.username), code };
};

const owner = (env: Env, code: string) => (CODE_RE.test(code)
  ? env.DB.prepare('SELECT id, username FROM players WHERE friend_code = ?').bind(code).first<{ id: string; username: string }>()
  : null);
const badLink = () => error(404, "This friend link isn't valid. Ask your friend for a new one.");

/** `GET /api/friends`: my friends' bylines, A to Z, and my friend code. */
export async function getFriends(req: Request, env: Env) {
  const p = await authPlayer(req, env);
  return p ? json(await list(env, p.id)) : error(401, 'unknown player');
}

/** `GET /api/friends/invite/:code` (no auth): whose friend link this is, to show before signing up or accepting. */
export async function getInvite(env: Env, code: string) {
  const o = await owner(env, code);
  return o ? json({ username: o.username } satisfies FriendInvite) : badLink();
}

/** `POST /api/friends {code}`: open a friend link: its owner and I are friends, both ways. Twice changes nothing. */
export async function addFriend(req: Request, env: Env) {
  const p = await authPlayer(req, env);
  if (!p) return error(401, 'unknown player');
  const body = await readJson<{ code?: unknown }>(req);
  const o = await owner(env, typeof body?.code === 'string' ? body.code : '');
  if (!o) return badLink();
  if (o.id === p.id) return error(400, 'This is your own friend link. Send it to a friend.');
  // Both ways or neither. The limit (mine and theirs) is checked in the statement that adds, so requests sent all at
  // once can't pass it.
  const room = `(SELECT COUNT(*) FROM friends WHERE player_id = ?1) < ${MAX_FRIENDS} AND (SELECT COUNT(*) FROM friends WHERE player_id = ?2) < ${MAX_FRIENDS}`;
  await env.DB.prepare(`INSERT OR IGNORE INTO friends (player_id, friend_id)
    SELECT a, b FROM (SELECT ?1 AS a, ?2 AS b UNION ALL SELECT ?2, ?1) WHERE ${room}`).bind(p.id, o.id).run();
  const out = await list(env, p.id);
  if (!out.friends.includes(o.username)) return error(400, `You or they already have ${MAX_FRIENDS} friends, the most allowed.`);
  return json({ ...out, added: o.username } satisfies FriendAddedResponse, { status: 201 });
}

/** `DELETE /api/friends/:username`: stop being friends with that byline, both ways. */
export async function removeFriend(req: Request, env: Env, username: string) {
  const p = await authPlayer(req, env);
  if (!p) return error(401, 'unknown player');
  await env.DB.prepare(`WITH o AS (SELECT id FROM players WHERE username_key = ?2)
    DELETE FROM friends WHERE (player_id = ?1 AND friend_id = (SELECT id FROM o)) OR (friend_id = ?1 AND player_id = (SELECT id FROM o))`)
    .bind(p.id, decodeURIComponent(username).toLowerCase()).run();
  return json(await list(env, p.id));
}

/**
 * A friend link's page, `/friend/<code>`: the app, with the link preview (iMessage, Slack, X...) rewritten to say who
 * is asking: "@name wants to be friends on The Daily Scoop", over the friend card (public/og-friend.png). A code
 * that isn't anyone's gets the plain page (the app says the link isn't valid).
 */
export async function friendPage(req: Request, env: Env, code: string): Promise<Response> {
  const [page, o] = await Promise.all([env.ASSETS.fetch(req), owner(env, code)]);
  if (!o || !(page.headers.get('content-type') || '').includes('text/html')) return page;
  const site = env.SITE_URL?.replace(/\/$/, '') || new URL(req.url).origin;
  const title = `@${o.username} wants to be friends on The Daily Scoop`;
  const about = `Open this to become friends with @${o.username}, and see how you rank against each other every day.`;
  const content: Record<string, string> = {
    'og:title': title, 'og:description': about, 'og:url': `${site}/friend/${code}`,
    'og:image': `${site}/og-friend.png`, 'og:image:alt': `${title}. A friend invitation.`,
  };
  return new HTMLRewriter()
    .on('meta[property]', { element(e) { const v = content[e.getAttribute('property') ?? '']; if (v) e.setAttribute('content', v); } })
    .on('meta[name="description"]', { element(e) { e.setAttribute('content', about); } })
    .on('title', { element(e) { e.setInnerContent(title); } })
    .transform(page);
}
