// Friends: other bylines, added by username on the Account page. Mutual, with no request to accept: adding someone
// puts each of you on the other's friends list and friends board (worker/leaderboard.ts, who=friends), and removing
// them takes both off. A row each way in `friends`. It shows nothing that isn't on the public leaderboard already.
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

/** `POST /api/friends {username}`: make that byline and me friends, both ways. Adding one twice changes nothing. */
export async function addFriend(req: Request, env: Env) {
  const p = await authPlayer(req, env);
  if (!p) return error(401, 'unknown player');
  const body = await readJson<{ username?: unknown }>(req);
  const username = typeof body?.username === 'string' ? body.username.trim().replace(/^@/, '') : '';
  if (!USERNAME_RE.test(username)) return error(404, 'No byline by that name.');
  const friend = await env.DB.prepare('SELECT id FROM players WHERE username_key = ?').bind(username.toLowerCase()).first<{ id: string }>();
  if (!friend) return error(404, 'No byline by that name.');
  if (friend.id === p.id) return error(400, "That's you.");
  // Both ways or neither. The limit (mine and theirs) is checked in the statement that adds, so requests sent all at
  // once can't pass it.
  const room = `(SELECT COUNT(*) FROM friends WHERE player_id = ?1) < ${MAX_FRIENDS} AND (SELECT COUNT(*) FROM friends WHERE player_id = ?2) < ${MAX_FRIENDS}`;
  await env.DB.prepare(`INSERT OR IGNORE INTO friends (player_id, friend_id)
    SELECT a, b FROM (SELECT ?1 AS a, ?2 AS b UNION ALL SELECT ?2, ?1) WHERE ${room}`).bind(p.id, friend.id).run();
  const out = await list(env, p.id);
  if (!out.friends.some((f) => f.toLowerCase() === username.toLowerCase())) return error(400, `You or they already have ${MAX_FRIENDS} friends, the most allowed.`);
  return json(out, { status: 201 });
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
