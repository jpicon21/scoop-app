export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  CONTACT: string;       // contact email for the Wikimedia User-Agent
  SITE_URL?: string;     // the site's address, e.g. https://dailyscoop.app; pages opened on another one are sent there
  ADMIN_TOKEN?: string;  // secret: wrangler secret put ADMIN_TOKEN
  // Per-IP request limits (wrangler.jsonc "ratelimits"). Optional so a missing binding never blocks anyone.
  SIGNUP_LIMIT?: RateLimit;
  WRITE_LIMIT?: RateLimit;
  READ_LIMIT?: RateLimit;
  GOOGLE_CLIENT_ID?: string; // OAuth web client ID; empty = Google sign-in off
  TWITCH_CLIENT_ID?: string;     // secrets (deploy.yml copies them from the repository): the hourly Twitch snapshot (worker/twitch.ts); unset = off
  TWITCH_CLIENT_SECRET?: string;
  NIGHTLY_DISPATCH_TOKEN?: string; // secret (deploy.yml copies it from the repository): lets the cron start the nightly job (worker/nightly.ts)
  GITHUB_REPO?: string;           // "owner/name" of this repository, for that
  PIN_PEPPER?: string;       // secret: the key PINs are hashed with (worker/pin.ts); unset = PIN sign-in off. Never change it.
  ADSENSE_CLIENT?: string;       // AdSense publisher id, "ca-pub-…"; empty = no ads, no ads.txt
  ADSENSE_SLOT_FRONT?: string;   // ad unit id for the front page (under the masthead)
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

/**
 * Pages opened on the old workers.dev address or on www. move to SITE_URL (301), so there's one site: one set of
 * saved sign-ins and one address for search engines and AdSense. The API still answers on every address, so the
 * nightly job and tabs already open keep working. Local dev (localhost) is never redirected.
 *
 * Except Google's ad crawlers on www.: they get the page itself there. AdSense's review kept asking for
 * www.dailyscoop.app/ (8-12 times a day, a 301 each time) and turning the site down as "down or unavailable",
 * though it was listed without www. The page's canonical link still names SITE_URL.
 */
const AD_CRAWLER = /Mediapartners-Google|AdsBot-Google|Google-Display-Ads-Bot/i;
export function canonicalRedirect(req: Request, url: URL, env: Env): Response | null {
  if (!env.SITE_URL || url.pathname.startsWith('/api/') || (req.method !== 'GET' && req.method !== 'HEAD')) return null;
  const site = new URL(env.SITE_URL);
  if (url.host === site.host) return null;
  if (!url.hostname.endsWith('.workers.dev') && url.hostname !== `www.${site.hostname}`) return null;
  if (url.hostname === `www.${site.hostname}` && AD_CRAWLER.test(req.headers.get('user-agent') ?? '')) return null;
  return Response.redirect(`${site.origin}${url.pathname}${url.search}`, 301);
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
