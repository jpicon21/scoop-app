export interface Env {
  DB: D1Database;
  ASSETS: Fetcher;
  CONTACT: string;       // contact email for the Wikimedia User-Agent
  ADMIN_TOKEN?: string;  // secret: wrangler secret put ADMIN_TOKEN
  GOOGLE_CLIENT_ID?: string; // OAuth web client ID; empty = Google sign-in off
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
