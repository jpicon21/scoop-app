import { buildEdition, addDays, ymd } from './build';
import { DATE, canonicalRedirect, error, isAdmin, json, rateLimited, type Env } from './http';
import { memo } from './memo';
import { available, config, getMe, googleAuth, logout, register, rename, setPin, signInWithPin } from './players';
import { history, myRuns, submitAnonRun, submitRun } from './runs';
import { leaderboard, stats } from './leaderboard';
import { addFriend, friendPage, getFriends, getInvite, removeFriend } from './friends';
import { checkHot, editionExists, hotList, putEdition, putHot } from './hot';
import { snapTwitch, twitchDay } from './twitch';
import { easternHour, ensureNightly, nightlyRunning } from './nightly';
import { nextRelease, releasedDate } from '../shared/day';
import { PAGES } from '../shared/pages';
import { sitePage } from './pages';

const userAgent = (env: Env) => `ScoopGame/0.1 (https://github.com/; ${env.CONTACT})`;

async function build(env: Env, day: Date, force = false) {
  const date = ymd(day);
  if (!force) {
    const have = await env.DB.prepare('SELECT 1 FROM editions WHERE date = ?').bind(date).first();
    if (have) return { date, skipped: true };
  }
  const { edition, calls } = await buildEdition(day, userAgent(env));
  await env.DB.prepare('INSERT OR REPLACE INTO editions (date, data, created_at) VALUES (?, ?, datetime(\'now\'))')
    .bind(date, JSON.stringify(edition)).run();
  return {
    date, calls,
    counts: { pulse: edition.pulse.length, hot: Object.fromEntries(Object.entries(edition.hot).map(([k, v]) => [k, v.length])) },
  };
}

// Wikimedia publishes a day's numbers a few hours after midnight UTC, so we build "yesterday".
const yesterdayUTC = () => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); return addDays(d, -1); };

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const p = url.pathname;
    const moved = canonicalRedirect(req, url, env);
    if (moved) return moved;
    const limited = await rateLimited(req, env, p);
    if (limited) return limited;

    if (p === '/api/edition' || p.startsWith('/api/edition/')) {
      const date = p.split('/')[3];
      if (date && !DATE.test(date)) return error(400, 'bad date');
      // A day goes live at 3:15 AM Eastern (shared/day.ts), however early it was built: until then it isn't served.
      const live = releasedDate();
      if (date && date > live && !(await isAdmin(req, env))) return json({ error: 'not out yet' }, { status: 404 });
      // The newest edition changes when the next one goes live; a dated one only if it's rebuilt.
      const data = await memo(`edition:${date ?? `newest:${live}`}`, date ? 5 * 60e3 : 60e3, async () => (date
        ? await env.DB.prepare('SELECT data FROM editions WHERE date = ?').bind(date).first<{ data: string }>()
        : await env.DB.prepare('SELECT data FROM editions WHERE date <= ? ORDER BY date DESC LIMIT 1').bind(live).first<{ data: string }>())?.data ?? null);
      if (!data) return json({ error: 'no edition yet' }, { status: 404 });
      // Browsers keep the newest for up to 5 minutes, never past the next switch.
      const maxAge = date ? 300 : Math.max(0, Math.min(300, Math.floor((nextRelease() - Date.now()) / 1000)));
      return new Response(data, { headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${maxAge}` } });
    }

    if (p === '/api/config') return config(env);
    // Ad networks check this file to confirm who may sell ads on the site.
    if (p === '/ads.txt') {
      const pub = env.ADSENSE_CLIENT?.replace(/^ca-/, '');
      if (!pub) return new Response('Not found', { status: 404 });
      return new Response(`google.com, ${pub}, DIRECT, f08c47fec0942fa0\n`, { headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'public, max-age=3600' } });
    }
    if (p === '/api/players' && req.method === 'POST') return register(req, env);
    if (p === '/api/players/available') return available(url, env);
    if (p === '/api/auth/google' && req.method === 'POST') return googleAuth(req, env);
    if (p === '/api/auth/pin' && req.method === 'POST') return signInWithPin(req, env);
    if (p === '/api/auth/logout' && req.method === 'POST') return logout(req, env);
    if (p === '/api/me' && req.method === 'GET') return getMe(req, env);
    if (p === '/api/me' && req.method === 'PATCH') return rename(req, env);
    if (p === '/api/me/pin' && (req.method === 'PUT' || req.method === 'DELETE')) return setPin(req, env);
    if (p === '/api/runs' && req.method === 'POST') return submitRun(req, env);
    if (p === '/api/runs/anon' && req.method === 'POST') return submitAnonRun(req, env);
    if (p === '/api/runs' && req.method === 'GET') return myRuns(req, url, env);
    if (p === '/api/history') return history(req, env);
    if (p === '/api/leaderboard') return leaderboard(req, url, env);
    if (p === '/api/friends' && req.method === 'GET') return getFriends(req, env);
    if (p === '/api/friends' && req.method === 'POST') return addFriend(req, env);
    if (p.startsWith('/api/friends/invite/') && req.method === 'GET') return getInvite(env, p.split('/')[4]);
    if (p.startsWith('/api/friends/') && req.method === 'DELETE') return removeFriend(req, env, p.split('/')[3]);

    if (p.startsWith('/api/stats/')) return stats(p.split('/')[3], env);
    if (p === '/api/hot/check') return checkHot(url, env);
    if (p === '/api/hot/list') return hotList(url, env);

    // The nightly job's uploads: /api/admin/hot/:date/:cat, then /api/admin/edition/:date.
    const seg = p.split('/');
    if (p.startsWith('/api/admin/hot/') && req.method === 'PUT') return putHot(req, env, seg[4], seg[5]);
    if (p.startsWith('/api/admin/edition/') && req.method === 'PUT') return putEdition(req, env, seg[4]);
    if (p.startsWith('/api/admin/edition/') && seg[5] === 'exists') return editionExists(req, env, seg[4]);
    if (p.startsWith('/api/admin/twitch/') && req.method === 'GET') return twitchDay(req, env, seg[4]);

    if (p === '/api/admin/build' && req.method === 'POST') {
      if (!(await isAdmin(req, env))) return json({ error: 'unauthorized' }, { status: 401 });
      const d = url.searchParams.get('date');
      if (d && !DATE.test(d)) return error(400, 'bad date');
      const day = d ? new Date(`${d}T00:00:00Z`) : yesterdayUTC();
      try { return json(await build(env, day, true)); } catch (e) { return json({ error: String(e) }, { status: 502 }); }
    }

    if (p.startsWith('/api/')) return error(404, 'not found');
    // A friend link's page carries its own link preview ("@name wants to be friends").
    if (p.startsWith('/friend/') && req.method === 'GET') return friendPage(req, env, p.split('/')[2]);
    // Google Search Console's ownership file. Answered here, not as a static file: those are redirected to the
    // address without ".html", and Google's check doesn't follow redirects.
    if (p === '/google2ba89ecf5438ab10.html') return new Response('google-site-verification: google2ba89ecf5438ab10.html', { headers: { 'content-type': 'text/html; charset=utf-8' } });
    // The public pages carry their own title and description (search engines and ad reviewers don't run the app).
    if (req.method === 'GET' && PAGES[p]) return sitePage(req, env, p);
    return env.ASSETS.fetch(req);
  },

  async scheduled(c: ScheduledController, env: Env, ctx: ExecutionContext) {
    const at = new Date(c.scheduledTime);
    ctx.waitUntil((async () => {
      // A new day must be out by 3 AM Eastern, with full data. Wikimedia's day file is dated about 03:00 UTC but can
      // reach the job two hours later. At 12:15 AM and 1:15 AM Eastern, summer and winter (the cron runs at :15):
      // start the full nightly job (GitHub Actions) if the day isn't published and no run is going; GitHub's own schedule for it is best-effort, this is the guarantee.
      const et = easternHour(at), date = ymd(yesterdayUTC());
      if (et <= 1) {
        console.log('nightly', await ensureNightly(env, date).catch((e) => `check failed: ${String(e)}`));
      }
      // Last resort, 2:15 AM Eastern: if the full edition still isn't out, the smaller one (top-1000 list) so the day
      // starts by 3; not while a full run is about to finish. 3:15: again, whatever is going, if that one failed.
      if ((et === 2 && !(await nightlyRunning(env).catch(() => null))) || et === 3) {
        const r = await build(env, yesterdayUTC()).catch((e) => { console.error('build failed', e); return null; });
        console.log('edition', JSON.stringify(r));
        if (!r?.skipped) return; // a build uses most of a run's outside requests: that hour goes without Twitch
      }
      // Every hour: the channels live on Twitch, for What's Hot's streamers.
      await snapTwitch(env, at).then((r) => console.log('twitch', JSON.stringify(r))).catch((e) => console.error('twitch failed', String(e)));
    })());
  },
} satisfies ExportedHandler<Env>;
