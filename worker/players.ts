// Players and sessions.
// Everyone starts as a guest: a unique username plus a random session token kept in the browser
// (only its hash is stored). Linking Google is optional and lets the same player sign in on other
// devices, so their runs and daily streak follow them.
import { USERNAME_RE, USERNAME_RULE, type GoogleAuthResponse, type Me, type RegisterResponse } from '../shared/types';
import { error, json, readJson, type Env } from './http';
import { BadGoogleToken, verifyGoogleIdToken } from './google';

const hex = (buf: ArrayBuffer | Uint8Array) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const isUniqueError = (e: unknown) => String(e).includes('UNIQUE');
const bearer = (req: Request) => /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get('authorization') || '')?.[1] ?? null;

type Row = Me & { google_sub: string | null };

/** The player making this request, from `Authorization: Bearer <token>`, or null. */
export async function authPlayer(req: Request, env: Env): Promise<Row | null> {
  const t = bearer(req);
  if (!t) return null;
  return env.DB.prepare(
    'SELECT p.id, p.username, p.email, p.google_sub FROM sessions s JOIN players p ON p.id = s.player_id WHERE s.token_hash = ?',
  ).bind(await sha256(t)).first<Row>();
}

/** A fresh session token for a player. Returns the raw token (only its hash is stored). */
async function newSession(env: Env, playerId: string) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.prepare('INSERT INTO sessions (token_hash, player_id) VALUES (?, ?)').bind(await sha256(token), playerId).run();
  return token;
}

const me = (r: Row): Me => ({ id: r.id, username: r.username, email: r.email });

async function google(env: Env, credential: unknown) {
  if (!env.GOOGLE_CLIENT_ID) throw new BadGoogleToken('Google sign-in is not set up');
  if (typeof credential !== 'string' || credential.length > 4096) throw new BadGoogleToken('missing credential');
  return verifyGoogleIdToken(credential, env.GOOGLE_CLIENT_ID, env.GOOGLE_JWKS_URL || undefined);
}

/* ---------------------------------------------------------------- routes */

export const config = (env: Env) => json({
  googleClientId: env.GOOGLE_CLIENT_ID || null,
  ads: env.ADSENSE_CLIENT ? { client: env.ADSENSE_CLIENT, slots: { results: env.ADSENSE_SLOT_RESULTS || null, board: env.ADSENSE_SLOT_BOARD || null, rail: env.ADSENSE_SLOT_RAIL || null } } : null,
  contact: env.CONTACT?.includes('@') ? env.CONTACT : null,
});

export async function available(url: URL, env: Env) {
  const u = url.searchParams.get('u') || '';
  if (!USERNAME_RE.test(u)) return json({ available: false, reason: USERNAME_RULE });
  const taken = await env.DB.prepare('SELECT 1 FROM players WHERE username_key = ?').bind(u.toLowerCase()).first();
  return json(taken ? { available: false, reason: 'That username is taken.' } : { available: true });
}

/** Sign up. With a Google `credential`, the new player is linked to that Google account straight away. */
export async function register(req: Request, env: Env) {
  const body = await readJson<{ username?: unknown; credential?: unknown }>(req);
  const username = typeof body?.username === 'string' ? body.username.trim() : '';
  if (!USERNAME_RE.test(username)) return error(400, USERNAME_RULE);

  let g: { sub: string; email: string | null } | null = null;
  if (body?.credential != null) {
    try { g = await google(env, body.credential); } catch (e) { if (e instanceof BadGoogleToken) return error(401, e.message); throw e; }
    if (await env.DB.prepare('SELECT 1 FROM players WHERE google_sub = ?').bind(g.sub).first()) {
      return error(409, 'That Google account already has a player. Sign in with Google instead.');
    }
  }

  const id = crypto.randomUUID();
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  const hash = await sha256(token);
  try {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO players (id, username, username_key, token_hash, google_sub, email) VALUES (?, ?, ?, ?, ?, ?)')
        .bind(id, username, username.toLowerCase(), hash, g?.sub ?? null, g?.email ?? null),
      env.DB.prepare('INSERT INTO sessions (token_hash, player_id) VALUES (?, ?)').bind(hash, id),
    ]);
  } catch (e) {
    if (isUniqueError(e)) return error(409, 'That username is taken.');
    throw e;
  }
  return json({ id, username, email: g?.email ?? null, token } satisfies RegisterResponse, { status: 201 });
}

/**
 * Google sign-in, from the onboarding dialog (no session yet) or from Settings (guest session).
 *  - Google account already has a player: sign in as that player. A guest's runs on this device are
 *    merged in (where that player hasn't already filed the same section that day), then the guest is removed.
 *  - New Google account + guest session: link it to the guest. Nothing else changes.
 *  - New Google account, no usable session: the client must pick a username (register with credential).
 */
export async function googleAuth(req: Request, env: Env) {
  const body = await readJson<{ credential?: unknown }>(req);
  let g;
  try { g = await google(env, body?.credential); } catch (e) { if (e instanceof BadGoogleToken) return error(401, e.message); throw e; }

  const current = await authPlayer(req, env);
  const owner = await env.DB.prepare('SELECT id, username, email, google_sub FROM players WHERE google_sub = ?').bind(g.sub).first<Row>();

  if (owner) {
    if (current?.id === owner.id) return json({ status: 'linked', player: me(owner) } satisfies GoogleAuthResponse);
    let merged = 0;
    if (current && !current.google_sub) {
      const [moved] = await env.DB.batch([
        env.DB.prepare(`UPDATE runs SET player_id = ?1 WHERE player_id = ?2
          AND NOT EXISTS (SELECT 1 FROM runs o WHERE o.player_id = ?1 AND o.date = runs.date AND o.mode = runs.mode)`).bind(owner.id, current.id),
        env.DB.prepare('DELETE FROM runs WHERE player_id = ?').bind(current.id),
        env.DB.prepare('DELETE FROM sessions WHERE player_id = ?').bind(current.id),
        env.DB.prepare('DELETE FROM players WHERE id = ?').bind(current.id),
      ]);
      merged = moved.meta.changes;
    }
    if (g.email && g.email !== owner.email) {
      await env.DB.prepare('UPDATE players SET email = ? WHERE id = ?').bind(g.email, owner.id).run();
      owner.email = g.email;
    }
    const token = await newSession(env, owner.id);
    return json({ status: 'signed-in', player: me(owner), token, merged } satisfies GoogleAuthResponse);
  }

  if (current && !current.google_sub) {
    await env.DB.prepare("UPDATE players SET google_sub = ?, email = ?, updated_at = datetime('now') WHERE id = ?")
      .bind(g.sub, g.email, current.id).run();
    return json({ status: 'linked', player: { ...me(current), email: g.email } } satisfies GoogleAuthResponse);
  }
  return json({ status: 'needs-username' } satisfies GoogleAuthResponse);
}

export async function logout(req: Request, env: Env) {
  const t = bearer(req);
  if (t) await env.DB.prepare('DELETE FROM sessions WHERE token_hash = ?').bind(await sha256(t)).run();
  return json({ ok: true });
}

export async function getMe(req: Request, env: Env) {
  const p = await authPlayer(req, env);
  return p ? json(me(p)) : error(401, 'unknown player');
}

export async function rename(req: Request, env: Env) {
  const p = await authPlayer(req, env);
  if (!p) return error(401, 'unknown player');
  const body = await readJson<{ username?: unknown }>(req);
  const username = typeof body?.username === 'string' ? body.username.trim() : '';
  if (!USERNAME_RE.test(username)) return error(400, USERNAME_RULE);
  try {
    await env.DB.prepare("UPDATE players SET username = ?, username_key = ?, updated_at = datetime('now') WHERE id = ?")
      .bind(username, username.toLowerCase(), p.id).run();
  } catch (e) {
    if (isUniqueError(e)) return error(409, 'That username is taken.');
    throw e;
  }
  return json({ ...me(p), username } satisfies Me);
}
