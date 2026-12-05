// Making sure each day's full edition goes out on time. GitHub's own schedule for the nightly job (nightly.yml) is
// best-effort and can start late or not at all, so the Worker's cron, which Cloudflare runs reliably every hour, also
// starts the job through GitHub's API whenever yesterday's edition is still missing and no run is going.
// Needs NIGHTLY_DISPATCH_TOKEN (a fine-grained GitHub token for this repository with Actions: read and write;
// deploy.yml copies it from the repository's secrets) and GITHUB_REPO ("owner/name", in wrangler.jsonc).
import type { Env } from './http';

/** The hour (0-23) in US Eastern time, which the day's deadline (3 AM) is set in; follows daylight saving. */
export const easternHour = (at: Date) =>
  Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/New_York', hour: 'numeric', hourCycle: 'h23' }).format(at)) % 24;

const github = (env: Env, path: string, init: RequestInit = {}) =>
  fetch(`https://api.github.com/repos/${env.GITHUB_REPO}/actions/workflows/nightly.yml${path}`, {
    ...init,
    headers: {
      authorization: `Bearer ${env.NIGHTLY_DISPATCH_TOKEN}`, accept: 'application/vnd.github+json',
      'x-github-api-version': '2022-11-28', 'user-agent': 'scoop-worker', ...(init.headers ?? {}),
    },
  });

/** Whether a nightly run is going or waiting to start (null: couldn't tell). */
export async function nightlyRunning(env: Env): Promise<boolean | null> {
  if (!env.NIGHTLY_DISPATCH_TOKEN || !env.GITHUB_REPO) return null;
  for (const status of ['in_progress', 'queued']) {
    const r = await github(env, `/runs?status=${status}&per_page=1`);
    if (!r.ok) return null;
    if (((await r.json()) as { total_count: number }).total_count > 0) return true;
  }
  return false;
}

/** Starts the nightly job for `date` unless that edition is out or a run is already going. Says what it did. */
export async function ensureNightly(env: Env, date: string): Promise<string> {
  if (await env.DB.prepare('SELECT 1 FROM editions WHERE date = ?').bind(date).first()) return 'published';
  if (!env.NIGHTLY_DISPATCH_TOKEN || !env.GITHUB_REPO) return 'no NIGHTLY_DISPATCH_TOKEN: cannot start the nightly job';
  const running = await nightlyRunning(env);
  if (running) return 'running';
  const r = await github(env, '/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main', inputs: { date } }), headers: { 'content-type': 'application/json' } });
  return r.ok ? `started (${date})` : `dispatch failed: ${r.status} ${(await r.text()).slice(0, 200)}`;
}
