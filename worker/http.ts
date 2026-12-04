export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  CONTACT: string;       // contact email for the Wikimedia User-Agent
  ADMIN_TOKEN?: string;  // secret: wrangler secret put ADMIN_TOKEN
  // Per-IP request limits (wrangler.jsonc "ratelimits"). Optional so a missing binding never blocks anyone.
  SIGNUP_LIMIT?: RateLimit;
  WRITE_LIMIT?: RateLimit;
  READ_LIMIT?: RateLimit;
  GOOGLE_CLIENT_ID?: string; // OAuth web client ID; empty = Google sign-in off
  PIN_PEPPER?: string;       // secret: the key PINs are hashed with (worker/pin.ts); unset = PIN sign-in off. Never change it.
  ADSENSE_CLIENT?: string;       // AdSense publisher id, "ca-pub-…"; empty = no ads, no ads.txt
  ADSENSE_SLOT_RESULTS?: string; // ad unit id for the results screen
  ADSENSE_SLOT_BOARD?: string;   // ad unit id for the leaderboard
  ADSENSE_SLOT_RAIL?: string;    // ad unit id for the desktop side rails (left and right)
  GOOGLE_JWKS_URL?: string;  // test hook only (local .dev.vars); defaults to Google's real signing keys
}

export const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const json = (data: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(data), { ...init, headers: { 'content-type': 'application/json; charset=utf-8', ...(init.headers || {}) } });

export const error = (status: number, message: string) => json({ error: message }, { status });

export async function readJson<T>(req: Request): Promise<T | null> {
  try { return (await req.json()) as T; } catch { return null; }
}

/** Is the request signed with the admin token? Compared in constant time, as SHA-256 digests so the lengths match. */
export async function isAdmin(req: Request, env: Env): Promise<boolean> {
  if (!env.ADMIN_TOKEN) return false;
  const enc = new TextEncoder();
  const [got, want] = await Promise.all([req.headers.get('authorization') ?? '', `Bearer ${env.ADMIN_TOKEN}`]
    .map((s) => crypto.subtle.digest('SHA-256', enc.encode(s))));
  return crypto.subtle.timingSafeEqual(got, want);
}

/** Sign-ups, renames and sign-ins: the tighter limit. */
const SIGNUPS = new Set(['/api/players', '/api/me', '/api/auth/google', '/api/auth/pin']);

/**
 * Per-IP limits on the API, so a script can't flood sign-ups or the database. Generous enough for a classroom
 * on one network: sign-ups, renames and sign-ins 30 a minute, other writes 60, reads 600 (What's Hot checks every guess).
 * Counts are per Cloudflare location and approximate. The nightly job's admin routes aren't limited.
 */
export async function rateLimited(req: Request, env: Env, path: string): Promise<Response | null> {
  if (!path.startsWith('/api/') || path.startsWith('/api/admin/')) return null;
  const m = req.method;
  const limiter = m === 'GET' || m === 'HEAD' ? env.READ_LIMIT
    : SIGNUPS.has(path) ? env.SIGNUP_LIMIT
    : env.WRITE_LIMIT;
  if (!limiter) return null;
  const { success } = await limiter.limit({ key: req.headers.get('cf-connecting-ip') ?? 'local' });
  return success ? null : json({ error: 'Too many requests. Try again in a minute.' }, { status: 429, headers: { 'retry-after': '60' } });
}
