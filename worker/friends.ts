// Friends: a player's own list of other bylines, added by username on the Account page. One-way and without approval:
// adding someone puts them on your friends board (worker/leaderboard.ts, who=friends), not you on theirs. It shows
// nothing that isn't on the public leaderboard already.
import { USERNAME_RE, type FriendsResponse } from '../shared/types';
import { error, json, readJson, type Env } from './http';
import { authPlayer } from './players';

/** The most friends one player can have. */
export const MAX_FRIENDS = 100;

/** A player and their friends, as a SQL list of player ids. `me` is the bound parameter holding the player's id. */
export const circleSql = (me: string) => `(SELECT ${me} UNION ALL SELECT friend_id FROM friends WHERE player_id = ${me})`;

const list = async (env: Env, id: string) => ({
  friends: (await env.DB.prepare('SELECT p.username FROM friends f JOIN players p ON p.id = f.friend_id WHERE f.player_id = ? ORDER BY p.username_key')
    .bind(id).all<{ username: string }>()).results.map((r) => r.username),
} satisfies FriendsResponse);

/** `GET /api/friends`: my friends' bylines, A to Z. */
export async function getFriends(req: Request, env: Env) {
  const p = await authPlayer(req, env);
  return p ? json(await list(env, p.id)) : error(401, 'unknown player');
}

/** `POST /api/friends {username}`: add a byline to my friends. Adding one twice changes nothing. */
export async function addFriend(req: Request, env: Env) {
  const p = await authPlayer(req, env);
  if (!p) return error(401, 'unknown player');
  const body = await readJson<{ username?: unknown }>(req);
  const username = typeof body?.username === 'string' ? body.username.trim().replace(/^@/, '') : '';
  if (!USERNAME_RE.test(username)) return error(404, 'No byline by that name.');
  const friend = await env.DB.prepare('SELECT id FROM players WHERE username_key = ?').bind(username.toLowerCase()).first<{ id: string }>();
  if (!friend) return error(404, 'No byline by that name.');
  if (friend.id === p.id) return error(400, "That's you.");
  // The limit is checked in the same statement that adds, so requests sent all at once can't pass it.
  await env.DB.prepare(`INSERT OR IGNORE INTO friends (player_id, friend_id)
    SELECT ?1, ?2 WHERE (SELECT COUNT(*) FROM friends WHERE player_id = ?1) < ${MAX_FRIENDS}`).bind(p.id, friend.id).run();
  const out = await list(env, p.id);
  if (!out.friends.some((f) => f.toLowerCase() === username.toLowerCase())) return error(400, `You can have up to ${MAX_FRIENDS} friends.`);
  return json(out, { status: 201 });
}

/** `DELETE /api/friends/:username`: take a byline off my friends. */
export async function removeFriend(req: Request, env: Env, username: string) {
  const p = await authPlayer(req, env);
  if (!p) return error(401, 'unknown player');
  await env.DB.prepare('DELETE FROM friends WHERE player_id = ?1 AND friend_id = (SELECT id FROM players WHERE username_key = ?2)')
    .bind(p.id, decodeURIComponent(username).toLowerCase()).run();
  return json(await list(env, p.id));
}
