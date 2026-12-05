// Players and sessions.
// Everyone starts as a guest: a unique username plus a random session token kept in the browser
// (only its hash is stored). Linking Google or setting a PIN is optional and lets the same player sign in
// on other devices, so their runs and daily streak follow them.
import { PIN_RE, USERNAME_RE, USERNAME_RULE, pinProblem, type GoogleAuthResponse, type Me, type PinAuthResponse, type RegisterResponse } from '../shared/types';
import { error, json, readJson, type Env } from './http';
import { BadGoogleToken, verifyGoogleIdToken } from './google';
import { FIRST_LOCK_MIN, LOCK_AFTER, MAX_LOCK_MIN, lockLeft, pinHash, pinMatches } from './pin';

const hex = (buf: ArrayBuffer | Uint8Array) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
const sha256 = async (s: string) => hex(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)));
const isUniqueError = (e: unknown) => String(e).includes('UNIQUE');
const bearer = (req: Request) => /^Bearer ([0-9a-f]{64})$/.exec(req.headers.get('authorization') || '')?.[1] ?? null;

type Row = Omit<Me, 'pin'> & { google_sub: string | null; pin: number };
const ROW = 'p.id, p.username, p.email, p.google_sub, p.pin_hash IS NOT NULL AS pin';

/** The player making this request, from `Authorization: Bearer <token>`, or null. */
export async function authPlayer(req: Request, env: Env): Promise<Row | null> {
  const t = bearer(req);
  if (!t) return null;
  return env.DB.prepare(`SELECT ${ROW} FROM sessions s JOIN players p ON p.id = s.player_id WHERE s.token_hash = ?`)
    .bind(await sha256(t)).first<Row>();
}

/** A fresh session token for a player. Returns the raw token (only its hash is stored). */
async function newSession(env: Env, playerId: string) {
  const token = hex(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.prepare('INSERT INTO sessions (token_hash, player_id) VALUES (?, ?)').bind(await sha256(token), playerId).run();
  return token;
}

const me = (r: Row): Me => ({ id: r.id, username: r.username, email: r.email, pin: !!r.pin });

/**
 * Signing in on a device that has a guest player: the guest's runs move into the account (where it hasn't
 * filed the same section that day), so do its friends (and anyone who added it now has the account instead), and
 * the guest is removed. Only a plain guest: one with Google or a PIN
 * can still be signed into, so it's left as it is. Returns how many runs moved.
 */
async function absorbGuest(env: Env, guest: Row | null, ownerId: string) {
  if (!guest || guest.id === ownerId || guest.google_sub || guest.pin) return 0;
  const [moved] = await env.DB.batch([
    env.DB.prepare(`UPDATE runs SET player_id = ?1 WHERE player_id = ?2
      AND NOT EXISTS (SELECT 1 FROM runs o WHERE o.player_id = ?1 AND o.date = runs.date AND o.mode = runs.mode)`).bind(ownerId, guest.id),
    env.DB.prepare('DELETE FROM runs WHERE player_id = ?').bind(guest.id),
    env.DB.prepare('INSERT OR IGNORE INTO friends (player_id, friend_id) SELECT ?1, friend_id FROM friends WHERE player_id = ?2 AND friend_id != ?1').bind(ownerId, guest.id),
    env.DB.prepare('INSERT OR IGNORE INTO friends (player_id, friend_id) SELECT player_id, ?1 FROM friends WHERE friend_id = ?2 AND player_id != ?1').bind(ownerId, guest.id),
    env.DB.prepare('DELETE FROM friends WHERE player_id = ?1 OR friend_id = ?1').bind(guest.id),
    env.DB.prepare('DELETE FROM sessions WHERE player_id = ?').bind(guest.id),
    env.DB.prepare('DELETE FROM players WHERE id = ?').bind(guest.id),
  ]);
  return moved.meta.changes;
}

async function google(env: Env, credential: unknown) {
  if (!env.GOOGLE_CLIENT_ID) throw new BadGoogleToken('Google sign-in is not set up');
  if (typeof credential !== 'string' || credential.length > 4096) throw new BadGoogleToken('missing credential');
  return verifyGoogleIdToken(credential, env.GOOGLE_CLIENT_ID, env.GOOGLE_JWKS_URL || undefined);
}

/* ---------------------------------------------------------------- routes */

export const config = (env: Env) => json({
  googleClientId: env.GOOGLE_CLIENT_ID || null,
  pins: !!env.PIN_PEPPER,
  ads: env.ADSENSE_CLIENT ? { client: env.ADSENSE_CLIENT, slots: { front: env.ADSENSE_SLOT_FRONT || null, board: env.ADSENSE_SLOT_BOARD || null, rail: env.ADSENSE_SLOT_RAIL || null } } : null,
  contact: env.CONTACT?.includes('@') ? env.CONTACT : null,
});

export async function available(url: URL, env: Env) {
  const u = url.searchParams.get('u') || '';
  if (!USERNAME_RE.test(u)) return json({ available: false, reason: USERNAME_RULE });
  const taken = await env.DB.prepare('SELECT 1 FROM players WHERE username_key = ?').bind(u.toLowerCase()).first();
  return json(taken ? { available: false, reason: 'That username is taken.' } : { available: true });
}

/**
 * Sign up. With a Google `credential`, the new player is linked to that Google account straight away;
 * with a `pin`, it can be signed into from other devices.
 */
export async function register(req: Request, env: Env) {
  const body = await readJson<{ username?: unknown; credential?: unknown; pin?: unknown }>(req);
  const username = typeof body?.username === 'string' ? body.username.trim() : '';
  if (!USERNAME_RE.test(username)) return error(400, USERNAME_RULE);
  const pin = body?.pin == null || body.pin === '' ? null : String(body.pin);
  if (pin != null) {
    if (!env.PIN_PEPPER) return error(400, "PINs aren't set up on this server.");
    const bad = pinProblem(pin);
    if (bad) return error(400, bad);
  }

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
  const pinH = pin != null && env.PIN_PEPPER ? await pinHash(env.PIN_PEPPER, id, pin) : null;
  try {
    await env.DB.batch([
      env.DB.prepare('INSERT INTO players (id, username, username_key, token_hash, google_sub, email, pin_hash) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .bind(id, username, username.toLowerCase(), hash, g?.sub ?? null, g?.email ?? null, pinH),
      env.DB.prepare('INSERT INTO sessions (token_hash, player_id) VALUES (?, ?)').bind(hash, id),
    ]);
  } catch (e) {
    if (isUniqueError(e)) return error(409, 'That username is taken.');
    throw e;
  }
  return json({ id, username, email: g?.email ?? null, pin: !!pinH, token } satisfies RegisterResponse, { status: 201 });
}

/**
 * Google sign-in, from the onboarding dialog (no session yet) or from Settings (guest session).
 *  - Google account already has a player: sign in as that player. A plain guest on this device is
 *    merged in (absorbGuest).
 *  - New Google account + guest session: link it to the guest. Nothing else changes.
 *  - New Google account, no usable session: the client must pick a username (register with credential).
 */
export async function googleAuth(req: Request, env: Env) {
  const body = await readJson<{ credential?: unknown }>(req);
  let g;
  try { g = await google(env, body?.credential); } catch (e) { if (e instanceof BadGoogleToken) return error(401, e.message); throw e; }

  const current = await authPlayer(req, env);
  const owner = await env.DB.prepare(`SELECT ${ROW} FROM players p WHERE p.google_sub = ?`).bind(g.sub).first<Row>();

  if (owner) {
    if (current?.id === owner.id) return json({ status: 'linked', player: me(owner) } satisfies GoogleAuthResponse);
    const merged = await absorbGuest(env, current, owner.id);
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

/* ---------------------------------------------------------------- PINs */

const noPins = () => error(503, "PIN sign-in isn't set up on this server.");

/** `PUT /api/me/pin {pin}`: set or change this player's PIN. `DELETE /api/me/pin`: remove it. */
export async function setPin(req: Request, env: Env) {
  if (!env.PIN_PEPPER) return noPins();
  const p = await authPlayer(req, env);
  if (!p) return error(401, 'unknown player');
  let hash: string | null = null;
  if (req.method === 'PUT') {
    const body = await readJson<{ pin?: unknown }>(req);
    const pin = typeof body?.pin === 'string' ? body.pin : '';
    const bad = pinProblem(pin);
    if (bad) return error(400, bad);
    hash = await pinHash(env.PIN_PEPPER, p.id, pin);
  }
  await env.DB.prepare("UPDATE players SET pin_hash = ?, pin_fails = 0, pin_locked_until = NULL, updated_at = datetime('now') WHERE id = ?")
    .bind(hash, p.id).run();
  return json({ ...me(p), pin: hash != null } satisfies Me);
}

/**
 * `POST /api/auth/pin {username, pin}`: sign in on this device as the player with that byline and PIN.
 * Every try is counted before it's checked, in the same statement that checks the lock, so guesses sent all at
 * once can't slip past it: every LOCK_AFTER-th wrong try in a row locks the PIN (15 minutes, doubling up to a
 * day). A right PIN clears the count. A plain guest on this device is merged in, as with Google.
 */
export async function signInWithPin(req: Request, env: Env) {
  if (!env.PIN_PEPPER) return noPins();
  const body = await readJson<{ username?: unknown; pin?: unknown }>(req);
  const username = typeof body?.username === 'string' ? body.username.trim().toLowerCase() : '';
  const pin = typeof body?.pin === 'string' ? body.pin : '';
  const wrong = (left?: number) => error(401, "That byline and PIN don't match."
    + (left && left <= 2 ? ` ${left} more ${left === 1 ? 'try' : 'tries'} before it locks for a while.` : ''));
  const locked = (until: string) => error(429, `Too many wrong PINs for that byline. Try again in ${lockLeft(until)}.`);
  if (!USERNAME_RE.test(username) || !PIN_RE.test(pin)) return wrong();

  const tried = await env.DB.prepare(`UPDATE players SET pin_fails = pin_fails + 1,
      pin_locked_until = CASE WHEN (pin_fails + 1) % ?2 = 0
        THEN datetime('now', printf('+%d minutes', min(?4, ?3 << min((pin_fails + 1) / ?2 - 1, 10))))
        ELSE pin_locked_until END
    WHERE username_key = ?1 AND pin_hash IS NOT NULL AND (pin_locked_until IS NULL OR pin_locked_until <= datetime('now'))
    RETURNING id, username, email, google_sub, 1 AS pin, pin_hash, pin_fails, pin_locked_until`)
    .bind(username, LOCK_AFTER, FIRST_LOCK_MIN, MAX_LOCK_MIN)
    .first<Row & { pin_hash: string; pin_fails: number; pin_locked_until: string | null }>();
  if (!tried) {
    const lock = await env.DB.prepare("SELECT pin_locked_until AS until FROM players WHERE username_key = ? AND pin_hash IS NOT NULL AND pin_locked_until > datetime('now')")
      .bind(username).first<{ until: string }>();
    return lock ? locked(lock.until) : wrong();
  }
  if (!(await pinMatches(env.PIN_PEPPER, tried.id, pin, tried.pin_hash))) {
    return tried.pin_fails % LOCK_AFTER === 0 && tried.pin_locked_until ? locked(tried.pin_locked_until) : wrong(LOCK_AFTER - (tried.pin_fails % LOCK_AFTER));
  }

  await env.DB.prepare('UPDATE players SET pin_fails = 0, pin_locked_until = NULL WHERE id = ?').bind(tried.id).run();
  const merged = await absorbGuest(env, await authPlayer(req, env), tried.id);
  const token = await newSession(env, tried.id);
  return json({ player: me(tried), token, merged } satisfies PinAuthResponse);
}
