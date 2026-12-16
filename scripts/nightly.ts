// The nightly edition job (GitHub Actions, about 03:30 UTC; see .github/workflows/nightly.yml).
//
// What's Hot gets its lists from the full day of English Wikipedia views (Wikimedia's daily
// pageview_complete dump, every article that got a view) instead of the top-1000 list:
//   1. stream the dump and total each article's views (all access methods), keeping the top CANDIDATES;
//   2. map titles to Wikidata items (Wikipedia API) and sort items into categories (Wikidata SPARQL: types,
//      occupations and, to choose between a person's occupations, their description), the same way the Worker's builder does. Both are cached between runs, so after the first night
//      only new titles are looked up;
//   3. per category (shared/categories.ts), rank items by views (a redirect's views count for its article) and keep
//      up to the category's cap; pick the day's 8 (pickCategories: a seasonal one in season, up to 2 surging today,
//      then the ones asked longest ago, one per family) and upload only those;
//   4. build the rest of the edition (Pulse, the day list) with the Worker's builder, attach the
//      category sizes and top answers, and upload: each category's match keys, then the edition.
//
//   3b. Claude (one Message Batch) sorts the most-read titles Wikidata couldn't place and adds nicknames
//      for each category's top answers (scripts/claude-pass.ts); remembered in the same cache.
//   3c. In the news: GDELT's Global Knowledge Graph (scripts/news.ts) names the people and organizations in each
//      quarter hour's English-language news; the day's counts, matched to the day's items, rank the in-the-news
//      categories (most stories first). Without it, the day asks other categories.
//   3d. Twitch: the Worker notes the top 1,000 live channels every hour (worker/twitch.ts); the day's add up to hours
//      watched per channel, for "Name a Twitch streamer" (scripts/twitch.ts).
//
// Usage: npm run nightly -- [--date 2026-12-03] [--dump file.bz2] [--hourly] [--upload] [--force] [--wait 120] [--claude | --no-claude] [--no-sources]
// Env: SCOOP_URL + ADMIN_TOKEN (for --upload), CONTACT (a contact for the Wikimedia User-Agent).
import { spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { createInterface } from 'node:readline';
import { gunzipSync, gzipSync } from 'node:zlib';
import { addDays, buildEdition, classify, eligibleTitle, ymd, type Cat } from '../worker/build';
import { HOT_QUESTIONS, hotKeyBuckets, prepHot, reachableHot } from '../shared/game';
import { CATEGORIES, MIN_LIST, NOT_LISTED, REPEAT_DAYS, REPEAT_TOP, SEASON_TAGS, SURGE, newsCatsOf, parentOf, pickCategories, repeatsOf, surgeOf } from '../shared/categories';
import { norm } from '../shared/format';
import { makeRng } from '../shared/rng';
import type { DeepList, Edition, HotItem } from '../shared/types';
import { CLAUDE_MODEL, catOf, claudePass, type Ent, type PassCache } from './claude-pass';
import { fetchNews, matchNews, type NewsItem } from './news';
import { SOURCES } from './sources';
import { matchEntries, mergeTrends, parseLinks, type Trend } from './trends';
import { MIN_SNAPS, parseTwitchNames, streamerItem, tallyTwitch, type Streamer, type TwitchNames, type TwitchSnap } from './twitch';
import { hourlyUrls, stitchHourly } from './hourly';
import { parseProp, parseRedirect, resolveTitles } from './wikidump';
import { releaseAt } from '../shared/day';

/** Entries kept per category: broad categories have far more articles read on a given day than narrow ones. */
const capOf = (c: Cat) => CATEGORIES[c]?.cap ?? 4500;
/** A category's heat: its top this-many answers' views. */
const HEAT_TOP = 10;
/** Days of heat kept. */
const HEAT_DAYS = 28;
/** How far back the job looks for when each category was last asked. */
const ASKED_DAYS = 7;
/** Most-viewed eligible titles considered each night (down to about 17 views a day). */
const CANDIDATES = 1_000_000;
/**
 * New lookups a night of each kind (titles through the API, items, labels), most-read first: at about 8 seconds per
 * 10,000 items, a rules change re-sorts the whole cache in a night. The time limit before the release (late()) is the
 * real guard on a slow night. What's left waits for the next night.
 */
const LOOKUPS_PER_NIGHT = 400_000;
/** Articles with fewer views than this aren't kept while reading the dump (saves memory). */
const MIN_VIEWS = 5;
/** Top answers per category sent to the app (for review and "top answers were ..."). */
const TOP = 50;
/** Re-check an item's category after this many days, a page with no Wikidata item after this many. */
const ENT_TTL = 120, PAGE_TTL = 7;
/** Items' re-checks are spread over this many days after ENT_TTL, so they don't all come due the same night. */
const ENT_SPREAD = 30;
/** Forget a title that hasn't been among the candidates for this many days (and items no title points to). */
const KEEP_UNSEEN = 60;
/** Bump when the category rules in worker/build.ts change: every cached item is sorted again (labels and Claude's work are kept). */
const RULES_VERSION = 4;

// ---------------------------------------------------------------- args and env
const args = process.argv.slice(2);
const arg = (k: string) => { const i = args.indexOf(`--${k}`); return i >= 0 ? args[i + 1] : undefined; };
const flag = (k: string) => args.includes(`--${k}`);
/** `--lookups N`: fewer new lookups tonight, e.g. a re-run close to the release that has to finish fast. */
const lookupLimit = Number(arg('lookups') ?? LOOKUPS_PER_NIGHT);
const yesterday = () => { const d = new Date(); d.setUTCHours(0, 0, 0, 0); return addDays(d, -1); };
const day = arg('date') ? new Date(`${arg('date')}T00:00:00Z`) : yesterday();
const date = ymd(day), compact = date.replace(/-/g, '');
const root = join(dirname(new URL(import.meta.url).pathname), '..');
const cacheFile = arg('cache') ?? join(root, '.cache/entities.json.gz');
const outDir = arg('out') ?? join(root, '.cache/out');
// Wikimedia asks for a User-Agent with a way to reach you, and rate-limits clients without one far harder.
const UA = `ScoopGame/0.2 (daily trivia game; ${process.env.CONTACT || 'https://github.com/'}) nightly-build node`;
const { SCOOP_URL, ADMIN_TOKEN } = process.env;
const upload = flag('upload');
if (upload && (!SCOOP_URL || !ADMIN_TOKEN)) { console.error('--upload needs SCOOP_URL and ADMIN_TOKEN'); process.exit(1); }

const t0 = Date.now();
/**
 * The edition goes live at 3:30 AM Eastern (shared/day.ts). Before then, lookups stop starting new batches
 * LOOKUP_MARGIN ahead of it and the Claude batch is waited on until CLAUDE_MARGIN ahead, so the build and upload
 * always fit; what's left waits for the next night. A run for a day already past its release, or one that doesn't publish
 * (no --upload, or --force), has no such limit.
 */
const LOOKUP_MARGIN = 40 * 60e3, CLAUDE_MARGIN = 12 * 60e3;
const release = releaseAt(date);
/**
 * A run GitHub's schedule starts before this (12:15 AM Eastern, the Worker's own first start) stops at once. Its
 * schedule can be most of a day late: past midnight UTC that's the next day's edition, hours before its file is out.
 */
const EARLIEST = release - 195 * 60e3;
// Only the nightly's own publish has the limit: a manual run (no upload, or --force) builds in full.
const timeLimited = upload && !flag('force');
const beforeRelease = (margin: number) => (timeLimited && t0 < release ? release - margin : Infinity);
let outOfTime = false;
/** Whether the night's lookups are out of time (logged once). */
function late() {
  if (Date.now() < beforeRelease(LOOKUP_MARGIN)) return false;
  if (!outOfTime) log(`out of time for lookups (the edition goes live at ${new Date(release).toISOString()}); the rest wait for the next night`);
  return (outOfTime = true);
}
const log = (...a: unknown[]) => console.log(`[${((Date.now() - t0) / 1000).toFixed(0).padStart(4)}s]`, ...a);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const today = Math.floor(Date.now() / 864e5);

// ---------------------------------------------------------------- HTTP
/**
 * Wikimedia's API limit for an identified client is 200 requests a minute: stay under it per host.
 * The query service limits by processing time instead, so its queries just run one at a time.
 */
const PACE: Record<string, number> = { 'en.wikipedia.org': 400, 'www.wikidata.org': 400, 'query.wikidata.org': 250 };
const nextSlot = new Map<string, number>();
async function paced(url: string) {
  const host = new URL(url).host, gap = PACE[host];
  if (!gap) return;
  const at = Math.max(Date.now(), nextSlot.get(host) ?? 0);
  nextSlot.set(host, at + gap);
  if (at > Date.now()) await sleep(at - Date.now());
}
async function get(url: string, init: RequestInit = {}, tries = 6): Promise<Response> {
  for (let i = 0; ; i++) {
    await paced(url);
    // A stalled connection would otherwise hang the night: give every request a deadline.
    const r = await fetch(url, { signal: AbortSignal.timeout(90_000), ...init, headers: { 'User-Agent': UA, 'Api-User-Agent': UA, ...(init.headers ?? {}) } }).catch((e) => e as Error);
    if (r instanceof Response && r.ok) return r;
    const status = r instanceof Response ? r.status : 0;
    if (i + 1 >= tries || (status && status !== 429 && status < 500)) throw new Error(`${status || (r as Error).message} ${url.slice(0, 160)}`);
    // Respect Retry-After; otherwise back off from 5 seconds.
    const wait = Number(r instanceof Response && r.headers.get('retry-after')) || 5 * 2 ** i;
    log(`  ${status || 'network error'}: waiting ${Math.min(120, wait)}s`);
    await sleep(Math.min(120, wait) * 1000);
  }
}
/** A MediaWiki API call (POST, so long batches fit), retried while the servers are lagged or busy. */
async function mw(base: string, params: Record<string, string>): Promise<any> {
  for (let i = 0; ; i++) {
    const r = await get(base, { method: 'POST', body: new URLSearchParams({ format: 'json', formatversion: '2', maxlag: '5', ...params }), headers: { 'content-type': 'application/x-www-form-urlencoded' } });
    const j: any = await r.json();
    if (!j.error) return j;
    if (i >= 8 || !['maxlag', 'ratelimited', 'internal_api_error_DBQueryError'].some((c) => String(j.error.code).startsWith(c))) throw new Error(`API error ${j.error.code}: ${j.error.info}`);
    await sleep(Math.min(60, 5 * 2 ** i) * 1000);
  }
}
async function sparql(query: string): Promise<any> {
  const r = await get('https://query.wikidata.org/sparql', {
    method: 'POST', body: new URLSearchParams({ query }),
    headers: { accept: 'application/sparql-results+json', 'content-type': 'application/x-www-form-urlencoded' },
  });
  return r.json();
}
/** Runs `fn` over `items` with `n` at a time. */
async function pool<T>(items: T[], n: number, fn: (x: T, i: number) => Promise<void>) {
  let next = 0;
  await Promise.all(Array.from({ length: n }, async () => { while (next < items.length) { const i = next++; await fn(items[i], i); } }));
}
const chunks = <T>(a: T[], n: number) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));

// ---------------------------------------------------------------- cache
/**
 * title -> [QID or '' for none, day checked, day last among the candidates];
 * QID -> category ('' none, '!' grim), label, aliases, day checked (see Ent).
 */
interface Cache extends PassCache {
  pages: Record<string, [string, number, number?]>;
  ents: Record<string, Ent>;
  rules?: number;
  /** Each day's heat per category (its top HEAT_TOP answers' views), for spotting a surge. */
  heat?: Record<string, Record<string, number>>;
  /** Seasonal categories by item (refreshSeasonTags), and the day they were fetched (refreshed weekly). */
  seasonTags?: { at: number; m: Record<string, string[]> };
  /** Wikidata's names for Twitch channels' owners, by login, and the day they were fetched (refreshed weekly). */
  twitchNames?: { at: number; m: TwitchNames };
}
function loadCache(): Cache {
  if (!existsSync(cacheFile)) return { pages: {}, ents: {} };
  try { return JSON.parse(gunzipSync(readFileSync(cacheFile)).toString()); } catch { return { pages: {}, ents: {} }; }
}
/** Drops titles not seen in KEEP_UNSEEN days, then items no title points to, so the cache doesn't grow forever. */
function pruneCache(c: Cache) {
  let titles = 0, items = 0;
  for (const [t, p] of Object.entries(c.pages)) if (today - (p[2] ?? p[1]) > KEEP_UNSEEN) { delete c.pages[t]; titles++; }
  const live = new Set(Object.values(c.pages).map((p) => p[0]));
  for (const ids of Object.values(c.pending?.chunks ?? {})) for (const q of ids) live.add(q); // a batch still out
  for (const q of Object.keys(c.ents)) if (!live.has(q)) { delete c.ents[q]; items++; }
  if (titles || items) log(`cache: forgot ${titles} titles and ${items} items not seen in ${KEEP_UNSEEN} days`);
}
function saveCache(c: Cache) {
  mkdirSync(dirname(cacheFile), { recursive: true });
  writeFileSync(cacheFile, gzipSync(JSON.stringify(c)));
}

// ---------------------------------------------------------------- 1. the dump
const DUMP_URL = `https://dumps.wikimedia.org/other/pageview_complete/${date.slice(0, 4)}/${date.slice(0, 7)}/pageviews-${compact}-user.bz2`;

/**
 * The day file gets until this long before the release (2:00 AM Eastern) to show up. From then on, the night's two
 * fallbacks, from Wikimedia's hourly files (scripts/hourly.ts): all 24 of them, which add up to exactly the day file;
 * or, when the last hours are late as well, the hours there are (MIN_HOURS at least): an edition a few percent light
 * beats none. Wikimedia's pipeline stalled an hour short of Dec 9, 2026, day file and all.
 */
const HOURLY_BEFORE = 90 * 60e3;
/** The fewest hours a short day is built from. */
const MIN_HOURS = 20;
/** Whether a dump file is out: the server's answer, or the error when it can't be reached (the caller tries again later). */
const head = (url: string): Promise<Response | Error> =>
  fetch(url, { method: 'HEAD', signal: AbortSignal.timeout(30_000), headers: { 'User-Agent': UA } }).catch((e) => e as Error);
/** A failed request's reason: fetch's own message is only "fetch failed". */
const reason = (e: Error) => (e.cause as { code?: string } | undefined)?.code ?? e.message;
/** The day's hourly files that are published, if there are enough of them to build from (else none). */
async function hourlyOut(): Promise<string[]> {
  const urls = hourlyUrls(compact);
  const ok = await Promise.all(urls.map((url) => head(url).then((r) => r instanceof Response && r.ok)));
  const have = urls.filter((_, i) => ok[i]);
  return have.length >= MIN_HOURS ? have : [];
}

async function fetchDump(): Promise<string> {
  const local = arg('dump');
  if (local) return local;
  const file = join(outDir, `pageviews-${compact}-user.bz2`);
  if (existsSync(file)) return file;
  // Published about 3 hours after the day ends: wait for it if we're early.
  const deadline = Date.now() + Number(arg('wait') ?? 0) * 60e3;
  for (;;) {
    const h = flag('hourly') ? null : await head(DUMP_URL);
    if (h instanceof Response && h.ok) break;
    const why = h instanceof Error ? `can't reach the dump server: ${reason(h)}` : h ? `${h.status} from ${h.headers.get('server') ?? 'the dump server'}` : '';
    // Still not out at the cutoff, or --hourly: the day from its hourly files.
    const hours = !h || Date.now() > release - HOURLY_BEFORE ? await hourlyOut() : [];
    if (hours.length) {
      log(`${h ? `the day file is late (${why}): ` : ''}building it from the hourly files${hours.length < 24 ? ` (ONLY ${hours.length} OF 24 HOURS ARE OUT: the day's counts will be light)` : ''}`);
      const parts = hours.map((url) => { const f = join(outDir, 'hourly', url.split('/').pop()!); if (!existsSync(f)) download(url, f); return f; });
      stitchHourly(parts, file);
      rmSync(join(outDir, 'hourly'), { recursive: true, force: true });
      log('stitched');
      return file;
    }
    if (!h) throw new Error(`fewer than ${MIN_HOURS} of the hourly files are published for ${date}`);
    if (Date.now() > deadline) throw new Error(`dump not published yet (${why}): ${DUMP_URL}`);
    log(`dump not out yet (${why}), waiting 5 minutes`);
    await sleep(5 * 60e3);
  }
  download(DUMP_URL, file);
  return file;
}

/** Downloads a dump file. curl, not fetch: half a gigabyte needs no overall deadline, and it can retry and resume mid-file. */
function download(url: string, file: string) {
  mkdirSync(dirname(file), { recursive: true });
  log('downloading', url);
  const part = `${file}.part`;
  const r = spawnSync('curl', ['-fsSL', '--retry', '8', '--retry-delay', '15', '--retry-all-errors', '-C', '-', '-A', UA, '-o', part, url], { stdio: 'inherit' });
  if (r.status !== 0) throw new Error(`download failed (curl exit ${r.status}): ${url}`);
  renameSync(part, file);
  log('downloaded');
}

/** Each line of a gzipped file, as it's unpacked. */
async function* gzLines(file: string) {
  const p = spawn('gzip', ['-dc', file], { stdio: ['ignore', 'pipe', 'inherit'] });
  yield* createInterface({ input: p.stdout, crlfDelay: Infinity });
}

/** At least this many titles to look up, and the database dumps are faster than the API (a few minutes, any number). */
const DUMPS_FROM = 20_000;
const DUMPS_URL = 'https://dumps.wikimedia.org/enwiki/latest/enwiki-latest-';

/**
 * Titles -> Wikidata items from the database dumps (scripts/wikidump.ts), in one download instead of an API call per
 * 50 titles. Only answers it finds are kept: a page newer than the dumps is left for the API.
 */
async function titlesFromDumps(titles: string[], pageIds: Map<string, number>): Promise<Map<string, string>> {
  const dir = join(outDir, 'enwiki');
  const want = new Set<number>();
  for (const t of titles) { const id = pageIds.get(t); if (id != null) want.add(id); }

  // Redirects first: their targets' items are wanted too.
  const redirectFile = join(dir, 'redirect.sql.gz');
  download(`${DUMPS_URL}redirect.sql.gz`, redirectFile);
  const redirects = new Map<number, string>();
  for await (const line of gzLines(redirectFile)) {
    const r = parseRedirect(line);
    if (r && want.has(r[0])) redirects.set(r[0], r[1]);
  }
  for (const target of redirects.values()) { const id = pageIds.get(target); if (id != null) want.add(id); }
  log(`dumps: ${redirects.size} redirects among the titles`);

  const propsFile = join(dir, 'page_props.sql.gz');
  download(`${DUMPS_URL}page_props.sql.gz`, propsFile);
  const items = new Map<number, string>();
  for await (const line of gzLines(propsFile)) {
    const r = parseProp(line);
    if (r && want.has(r[0])) items.set(r[0], r[1]);
  }
  rmSync(dir, { recursive: true, force: true });
  return resolveTitles(titles, pageIds, items, redirects);
}

/**
 * Every English Wikipedia article's views for the day (summed over access methods), MIN_VIEWS and up; and each one's
 * page id, for finding its Wikidata item in the database dumps (scripts/wikidump.ts).
 */
async function readDump(file: string): Promise<{ views: Map<string, number>; ids: Map<string, number> }> {
  const tool = spawnSync('lbzip2', ['--version']).error ? 'bzip2' : 'lbzip2';
  log(`reading the dump with ${tool}`);
  const p = spawn(tool, ['-dc', file], { stdio: ['ignore', 'pipe', 'inherit'] });
  const views = new Map<string, number>(), ids = new Map<string, number>();
  let cur = '', sum = 0, id = 0, seen = false;
  const flush = () => {
    if (!cur || sum < MIN_VIEWS) return;
    views.set(cur, (views.get(cur) ?? 0) + sum);
    if (id && !ids.has(cur)) ids.set(cur, id);
  };
  // Rows: wiki title page_id access daily hourly (page_id missing on some rows). Sorted by wiki, then title.
  for await (const line of createInterface({ input: p.stdout, crlfDelay: Infinity })) {
    if (!line.startsWith('en.wikipedia ')) {
      if (seen && line > 'en.wikipedia') break; // past English Wikipedia: done
      continue;
    }
    seen = true;
    const f = line.split(' ');
    const title = f[1], v = Number(f[f.length - 2]) || 0;
    if (title !== cur) { flush(); cur = title; sum = 0; id = 0; }
    sum += v;
    if (!id && f.length >= 6 && /^\d+$/.test(f[2])) id = Number(f[2]); // 'null' when unknown
  }
  flush();
  p.kill();
  return { views, ids };
}

// ---------------------------------------------------------------- 2. Wikidata
/**
 * Titles -> QIDs for titles not cached: from the database dumps when there are many, then the Wikipedia API (following
 * redirects) for the rest.
 */
async function lookupPages(titles: string[], cache: Cache, pageIds: Map<string, number>) {
  let due = titles.filter((t) => { const c = cache.pages[t]; return !c || (!c[0] && today - c[1] > PAGE_TTL); });
  if (due.length >= DUMPS_FROM && !flag('no-dumps') && !late()) {
    try {
      log(`titles to look up: ${due.length}; from the database dumps first`);
      const found = await titlesFromDumps(due, pageIds);
      for (const [t, q] of found) cache.pages[t] = [q, today];
      due = due.filter((t) => !found.has(t));
      log(`dumps: ${found.size} titles found; ${due.length} left for the API`);
      saveCache(cache);
    } catch (e) {
      log('dumps failed, using the API:', String(e)); // slower, never wrong
    }
  }
  const todo = due.slice(0, lookupLimit);
  log(`titles to look up: ${todo.length} of ${titles.length}${due.length > todo.length ? ` (${due.length - todo.length} left for later nights)` : ''}`);
  let done = 0;
  await pool(chunks(todo, 50), 2, async (batch) => {
    if (late()) return;
    const j = await mw('https://en.wikipedia.org/w/api.php', { action: 'query', prop: 'pageprops', ppprop: 'wikibase_item', redirects: '1', titles: batch.map((t) => t.replace(/_/g, ' ')).join('|') });
    const step = new Map<string, string>();
    for (const n of j.query?.normalized ?? []) step.set(n.from, n.to);
    for (const x of j.query?.redirects ?? []) step.set(x.from, x.to);
    const byTitle = new Map<string, string>();
    for (const p of j.query?.pages ?? []) if (p.pageprops?.wikibase_item) byTitle.set(p.title, p.pageprops.wikibase_item);
    for (const t of batch) {
      let k = t.replace(/_/g, ' ');
      for (let hop = 0; hop < 3 && step.has(k); hop++) k = step.get(k)!;
      cache.pages[t] = [byTitle.get(k) ?? '', today];
    }
    if (++done % 100 === 0) { log(`  titles ${done * 50}/${todo.length}`); saveCache(cache); }
  });
}

const qid = (u: string) => u.slice(u.lastIndexOf('/') + 1);

/** Days between refreshes of the seasonal tags. */
const SEASON_REFRESH = 7;
/**
 * Every item tagged for a seasonal category, people aside, by type, genre or main subject (Christmas film, horror
 * film, Halloween, ...): one small query per tag, refreshed weekly. Asking about genres in every item's query instead
 * made each one heavy enough for the query service to slow us right down (Dec 4: 3 minutes per 10,000 items, not 8s).
 */
async function refreshSeasonTags(cache: Cache) {
  if (cache.seasonTags && today - cache.seasonTags.at < SEASON_REFRESH) return;
  const m: Record<string, string[]> = {};
  try {
    for (const [tag, seasons] of Object.entries(SEASON_TAGS)) {
      const j = await sparql(`SELECT DISTINCT ?i WHERE { ?i wdt:P31|wdt:P136|wdt:P921 wd:${tag} . MINUS { ?i wdt:P31 wd:Q5 } }`);
      for (const b of j.results.bindings) { const q = qid(b.i.value); m[q] = [...new Set([...(m[q] ?? []), ...seasons])]; }
    }
  } catch (e) {
    log('seasonal tags failed; keeping the last ones:', String(e));
    return;
  }
  cache.seasonTags = { at: today, m };
  log(`seasonal tags: ${Object.keys(m).length} items`);
}
/** Each cached item's seasonal categories, from the tags. People and grim items have none. */
function applySeasons(cache: Cache) {
  const m = cache.seasonTags?.m;
  if (!m) return; // never fetched: keep what's there
  for (const [q, e] of Object.entries(cache.ents)) {
    const s = e.c === '!' || CATEGORIES[catOf(e)]?.people ? undefined : m[q];
    if (s?.length) e.s = s; else delete e.s;
  }
}

/**
 * Categories for QIDs not cached (or stale), from their P31 (instance of), P106 (occupation) and English description.
 * Seasonal categories come from the weekly tags (refreshSeasonTags).
 */
async function lookupEntities(ids: string[], cache: Cache) {
  // Each item's re-check day is spread by its id, so a night only re-checks a slice of them.
  const ttl = (q: string) => ENT_TTL + (Number(q.slice(1)) % ENT_SPREAD);
  const due = ids.filter((q) => { const e = cache.ents[q]; return !e || today - e.d > ttl(q); });
  const todo = due.slice(0, lookupLimit);
  log(`items to classify: ${todo.length} of ${ids.length}${due.length > todo.length ? ` (${due.length - todo.length} left for later nights)` : ''}`);
  let done = 0;
  await pool(chunks(todo, 400), 1, async (batch) => {
    if (late()) return;
    const query = `SELECT ?i (GROUP_CONCAT(DISTINCT ?t) AS ?ts) (GROUP_CONCAT(DISTINCT ?o) AS ?os) (SAMPLE(?d) AS ?desc) WHERE {
      VALUES ?i { ${batch.map((q) => `wd:${q}`).join(' ')} }
      OPTIONAL { ?i wdt:P31 ?t } OPTIONAL { ?i wdt:P106 ?o }
      OPTIONAL { ?i schema:description ?d FILTER(lang(?d) = 'en') } } GROUP BY ?i`;
    const j = await sparql(query);
    const got = new Set<string>();
    for (const b of j.results.bindings) {
      const id = qid(b.i.value);
      const split = (s?: { value: string }) => (s?.value ? s.value.split(' ').map(qid) : []);
      const p31 = split(b.ts);
      const { cat, grim } = classify({ aliases: [], p31, p106: split(b.os), desc: b.desc?.value });
      const prev = cache.ents[id];
      // Keep what Claude added (its category, nicknames) and the label if the category didn't change.
      cache.ents[id] = { c: grim ? '!' : cat ?? '', d: today, ...(prev?.c === (cat ?? '') && prev.l != null ? { l: prev.l, a: prev.a } : {}), ...(prev?.x ? { x: prev.x, m: prev.m } : prev?.m != null ? { m: prev.m } : {}), ...(prev?.k ? { k: prev.k } : {}), ...(prev?.s ? { s: prev.s } : {}) };
      got.add(id);
    }
    for (const id of batch) if (!got.has(id)) cache.ents[id] = { ...cache.ents[id], c: '', d: today };
    if (++done % 25 === 0) { log(`  items ${done * 400}/${todo.length}`); saveCache(cache); }
  });
}

/** English labels and aliases for items in a category that don't have them yet (query service, 200 at a time). */
async function lookupLabels(ids: string[], cache: Cache) {
  const due = ids.filter((q) => cache.ents[q].l == null);
  const todo = due.slice(0, lookupLimit);
  log(`labels to fetch: ${todo.length}${due.length > todo.length ? ` (${due.length - todo.length} left for later nights)` : ''}`);
  let done = 0;
  await pool(chunks(todo, 200), 1, async (batch) => {
    if (late()) return;
    const query = `SELECT ?i (SAMPLE(?l) AS ?label) (GROUP_CONCAT(DISTINCT ?a; SEPARATOR="\\u001f") AS ?as) WHERE {
      VALUES ?i { ${batch.map((q) => `wd:${q}`).join(' ')} }
      OPTIONAL { ?i rdfs:label ?l FILTER(LANG(?l) = "en") }
      OPTIONAL { ?i skos:altLabel ?a FILTER(LANG(?a) = "en") } } GROUP BY ?i`;
    const j = await sparql(query);
    for (const id of batch) cache.ents[id].l = cache.ents[id].l ?? '';
    for (const b of j.results.bindings) {
      const id = b.i.value.slice(b.i.value.lastIndexOf('/') + 1), e = cache.ents[id];
      if (!e) continue;
      e.l = b.label?.value ?? '';
      e.a = b.as?.value ? b.as.value.split('\u001f').slice(0, 8) : [];
    }
    if (++done % 25 === 0) log(`  labels ${done * 200}/${todo.length}`);
  });
}

// ---------------------------------------------------------------- 3. the lists
/** An item's titles (its article and redirects to it) and their views that day. */
type Read = { v: number; titles: string[] };
const plainTitle = (t: string) => t.replace(/_/g, ' ').replace(/\s*\(.*?\)\s*/g, '').trim();
/** The article's own title: the most-read of an item's titles (redirects to it come along as aliases). */
const mainTitle = (it: Read, views: Map<string, number>) => it.titles.reduce((a, b) => (views.get(b)! > views.get(a)! ? b : a));

/** A list entry for an item, worth `v`: its name (Wikidata label, else its article's title), with its other titles, aliases and nicknames. */
function hotItem(q: string, it: Read, v: number, cache: Cache, views: Map<string, number>, more: string[] = []): HotItem {
  const e = cache.ents[q], main = mainTitle(it, views);
  const raw = e.l || main.replace(/_/g, ' ');
  const n = raw.charAt(0).toUpperCase() + raw.slice(1);
  const a = [...new Set([plainTitle(main), ...(e.a ?? []), ...(e.k ?? []), ...it.titles.filter((t) => t !== main).slice(0, 8).map(plainTitle)])].filter((x) => x && x !== n);
  // Names from another source (AniList's titles), unless the answer already goes by them.
  const have = new Set([n, ...a].map(norm));
  for (const x of more) if (norm(x) && !have.has(norm(x))) { have.add(norm(x)); a.push(x); }
  return a.length ? { n, v, a } : { n, v };
}

/** The names an item goes by: its label, its articles' titles (as written: "Golden (Harry Styles song)" says whose it is) and Wikidata's aliases. */
const namesOf = (q: string, it: Read, cache: Cache) => [...new Set([cache.ents[q].l, ...it.titles.map((t) => t.replace(/_/g, ' ')), ...(cache.ents[q].a ?? [])].filter((x): x is string => !!x))];

function buildLists(views: Map<string, number>, titles: string[], cache: Cache, news?: Map<string, number>, twitch?: Streamer[], trends?: Trends) {
  // Group titles (articles and redirects to them) by item.
  const items = new Map<string, Read>();
  for (const t of titles) {
    const q = cache.pages[t]?.[0], e = q && cache.ents[q], c = catOf(e || undefined);
    if (!e || c === '!' || (!c && !e.s?.length) || NOT_LISTED.has(q)) continue;
    const it = items.get(q) ?? { v: 0, titles: [] };
    it.v += views.get(t)!;
    it.titles.push(t);
    items.set(q, it);
  }
  const lists: Partial<Record<Cat, HotItem[]>> = {};
  /** Each list's items in rank order, for the Claude pass. */
  const ids: Record<string, { q: string; n: string }[]> = {};
  /** A raised list's heat from views alone, so a raise isn't mistaken for a surge. */
  const plainHeat: Record<string, number> = {};
  const byCat = new Map<Cat, [string, Read][]>();
  for (const [q, it] of items) {
    const c = catOf(cache.ents[q]) as Cat;
    // Its own category, the broader one it's part of (a soccer player is also an athlete), and any seasonal ones (a
    // Christmas movie is also a movie).
    for (const k of [c, parentOf(c), ...(cache.ents[q].s ?? [])]) if (k) (byCat.get(k) ?? byCat.set(k, []).get(k)!).push([q, it]);
  }
  for (const [c, arr] of byCat) {
    if (!HOT_QUESTIONS[c] || CATEGORIES[c]?.retired) continue;
    arr.sort((x, y) => y[1].v - x[1].v);
    // Views, raised for what a second source has trending too (scripts/sources.ts).
    const up = trends?.get(c)?.size ? trends.get(c) : undefined;
    const score = (q: string, it: Read) => Math.round(it.v * (up?.get(q)?.boost ?? 1));
    if (up) {
      plainHeat[c] = arr.slice(0, HEAT_TOP).reduce((s, [, it]) => s + it.v, 0);
      arr.sort((x, y) => score(...y) - score(...x) || y[1].v - x[1].v);
    }
    lists[c] = arr.slice(0, capOf(c)).map(([q, it]) => {
      const x = hotItem(q, it, score(q, it), cache, views, up?.get(q)?.names);
      (ids[c] ??= []).push({ q, n: x.n });
      return x;
    });
  }
  // In the news: the items the news named (articles per item), most-named first, ties most-read first.
  const byNews = new Map<Cat, [string, Read][]>();
  for (const [q, n] of news ?? []) {
    const it = items.get(q);
    if (it && n > 0) for (const c of newsCatsOf(catOf(cache.ents[q]))) (byNews.get(c) ?? byNews.set(c, []).get(c)!).push([q, it]);
  }
  for (const [c, arr] of byNews) {
    arr.sort((x, y) => news!.get(y[0])! - news!.get(x[0])! || y[1].v - x[1].v);
    lists[c] = arr.slice(0, capOf(c)).map(([q, it]) => {
      const x = hotItem(q, it, news!.get(q)!, cache, views);
      (ids[c] ??= []).push({ q, n: x.n });
      return x;
    });
  }
  // Twitch: the day's channels by hours watched, named as Wikidata names their owners when it can.
  if (twitch?.length) {
    const names = cache.twitchNames?.m ?? {};
    lists.twitch = twitch.slice(0, capOf('twitch')).map((s) => {
      const wd = names[s.login], e = wd && cache.ents[wd.q];
      const x = streamerItem(s, wd, e?.k ?? []);
      if (e) (ids.twitch ??= []).push({ q: wd.q, n: x.n }); // Claude's nicknames need the item
      return x;
    });
  }
  return { lists, ids, items, plainHeat };
}

/** Every item an in-the-news question could ask about, with the names the news might use for it. */
function newsItems(items: Map<string, Read>, cache: Cache, views: Map<string, number>): NewsItem[] {
  const out: NewsItem[] = [];
  for (const [q, it] of items) {
    const e = cache.ents[q], c = catOf(e);
    if (!newsCatsOf(c).length) continue;
    out.push({ q, v: it.v, person: !!CATEGORIES[c]?.people, names: [...new Set([e.l, plainTitle(mainTitle(it, views)), ...(e.a ?? [])].filter((x): x is string => !!x))] });
  }
  return out;
}

/** A GDELT file, or null if it isn't there (a quarter hour GDELT skipped). Plain User-Agent: the contact in UA is for Wikimedia. */
async function gdeltZip(url: string): Promise<Buffer | null> {
  for (let i = 0; ; i++) {
    const r = await fetch(url, { signal: AbortSignal.timeout(60_000), headers: { 'User-Agent': 'ScoopGame/0.2 (daily trivia game) nightly-build node' } }).catch((e) => e as Error);
    if (r instanceof Response && r.ok) return Buffer.from(await r.arrayBuffer());
    if (r instanceof Response && r.status === 404) return null;
    if (i >= 2) { log(`  news: ${url}: ${r instanceof Response ? r.status : (r as Error).message}`); return null; }
    await sleep(5000 * 2 ** i);
  }
}

// ---------------------------------------------------------------- 3e. Second sources
/** Each raised category's answers: how much each is raised, and the source's titles for it. */
type Trends = Map<string, Map<string, Trend>>;
/**
 * What each source (scripts/sources.ts) has trending, matched to the day's answers in its categories, and a line
 * each for the report. Never throws: a source that fails leaves its list ranked by views alone.
 */
async function sourceTrends(items: Map<string, Read>, cache: Cache): Promise<{ trends: Trends; notes: string[] }> {
  const trends: Trends = new Map(), notes: string[] = [];
  for (const src of SOURCES) {
    try {
      const answers = [...items].filter(([q]) => { const c = catOf(cache.ents[q]); return src.cats.includes(c) || src.cats.includes(parentOf(c) ?? ''); }).map(([q, it]) => ({ q, names: namesOf(q, it, cache) }));
      if (!answers.length) { notes.push(`${src.name}: no answers in ${src.cats.join(', ')} today`); continue; }
      const entries = await src.fetch();
      let links = new Map<string, string[]>(), how = '';
      try { links = parseLinks((await sparql(src.query(entries))).results.bindings); } catch (e) { how = ` (Wikidata's ids failed: ${String(e)}${src.byTitle ? '; matched by title only' : ''})`; }
      const t = matchEntries(entries, links, answers, src);
      for (const c of src.cats) trends.set(c, mergeTrends(trends.get(c), t));
      const top = [...t].sort((a, b) => b[1].boost - a[1].boost).slice(0, 5).map(([q, x]) => `${cache.ents[q].l || answers.find((a) => a.q === q)?.names[0] || q} ×${x.boost.toFixed(2)}`);
      notes.push(`${src.name} (${src.cats.join(', ')}): ${entries.length} trending, ${t.size} matched to the ${answers.length} answers${how}${top.length ? `; raised most: ${top.join(', ')}` : ''}`);
    } catch (e) {
      notes.push(`${src.name}: failed (${String(e)}); ${src.cats.join(', ')} ranked by views alone`);
    }
  }
  return { trends, notes };
}

// ---------------------------------------------------------------- 3d. Twitch
/** Wikidata's names for Twitch channels' owners (every item with a Twitch channel ID, P5797), refreshed weekly. */
async function twitchNames(cache: Cache) {
  if (cache.twitchNames && today - cache.twitchNames.at < 7) return;
  try {
    const j = await sparql(`SELECT ?i ?id ?l (GROUP_CONCAT(DISTINCT ?a; SEPARATOR="\u001f") AS ?as) WHERE {
      ?i wdt:P5797 ?id .
      OPTIONAL { ?i rdfs:label ?l FILTER(LANG(?l) = "en") }
      OPTIONAL { ?i skos:altLabel ?a FILTER(LANG(?a) = "en") } } GROUP BY ?i ?id ?l`);
    cache.twitchNames = { at: today, m: parseTwitchNames(j.results.bindings) };
  } catch (e) {
    log('twitch names failed:', String(e)); // last week's names, or none: channels are then named as on Twitch
  }
}

/** The day's Twitch channels by hours watched (the Worker's hourly snapshots), and a line for the report. */
async function twitchDay(): Promise<{ streamers: Streamer[]; note: string }> {
  if (!SCOOP_URL || !ADMIN_TOKEN) return { streamers: [], note: 'not fetched (needs SCOOP_URL and ADMIN_TOKEN)' };
  try {
    const r = await get(`${SCOOP_URL}/api/admin/twitch/${date}`, { headers: { authorization: `Bearer ${ADMIN_TOKEN}` } }, 3);
    const { snaps } = (await r.json()) as { snaps: TwitchSnap[] };
    const streamers = tallyTwitch(snaps), note = `${snaps.length}/24 hourly snapshots, ${streamers.length} channels`;
    return snaps.length < MIN_SNAPS ? { streamers: [], note: `${note} (under ${MIN_SNAPS} snapshots, left out)` } : { streamers, note };
  } catch (e) {
    return { streamers: [], note: `failed (${String(e)})` };
  }
}

/**
 * What the last few editions asked: days since each category was asked (ASKED_DAYS back), and the top REPEAT_TOP
 * answers of each (normalized names, REPEAT_DAYS back), so today's categories don't repeat them.
 */
async function recentEditions() {
  const asked: Record<string, number> = {}, answers = new Set<string>();
  if (!SCOOP_URL) return { asked, answers };
  for (let d = 1; d <= Math.max(ASKED_DAYS, REPEAT_DAYS); d++) {
    try {
      const e = (await (await get(`${SCOOP_URL}/api/edition/${ymd(addDays(day, -d))}`, {}, 2)).json()) as Edition;
      const lists: Record<string, HotItem[]> = e.deep ? Object.fromEntries(Object.entries(e.deep).map(([c, l]) => [c, l.top])) : e.hot ?? {};
      if (d <= ASKED_DAYS) for (const c of Object.keys(lists)) asked[c] ??= d;
      if (d <= REPEAT_DAYS) for (const n of Object.values(lists).flatMap((l) => l.slice(0, REPEAT_TOP).map((x) => x.n))) answers.add(norm(n));
    } catch { /* nothing published that day */ }
  }
  return { asked, answers };
}

// ---------------------------------------------------------------- 4. publish
async function put(path: string, body: string) {
  const r = await get(`${SCOOP_URL}${path}`, { method: 'PUT', body, headers: { authorization: `Bearer ${ADMIN_TOKEN}`, 'content-type': 'text/plain' } }, 3);
  return r.json();
}

// ---------------------------------------------------------------- 5. a build saved for a re-run
// The finished edition and its lists, saved before uploading (and kept by the workflow's cache), so a run that fails
// at the upload is re-run in a minute instead of rebuilding everything. --rebuild ignores it.
const builtFile = join(outDir, `built-${date}.json`);
function saveBuilt(body: string, buckets: Record<string, string>) {
  mkdirSync(outDir, { recursive: true });
  writeFileSync(join(outDir, `edition-${date}.json`), body);
  for (const [c, text] of Object.entries(buckets)) writeFileSync(join(outDir, `hot-${date}-${c}.tsv`), text);
  writeFileSync(builtFile, JSON.stringify({ date, cats: Object.keys(buckets) })); // last: the build is all there
}
function loadBuilt(): { body: string; buckets: Record<string, string> } | undefined {
  if (flag('rebuild') || !existsSync(builtFile)) return;
  try {
    const { cats } = JSON.parse(readFileSync(builtFile, 'utf8')) as { cats: string[] };
    return { body: readFileSync(join(outDir, `edition-${date}.json`), 'utf8'), buckets: Object.fromEntries(cats.map((c) => [c, readFileSync(join(outDir, `hot-${date}-${c}.tsv`), 'utf8')])) };
  } catch {
    return; // incomplete: build again
  }
}

/** Whether the day's edition is published, and whether it's the full one or being played. */
async function published() {
  const r = await get(`${SCOOP_URL}/api/admin/edition/${date}/exists`, { headers: { authorization: `Bearer ${ADMIN_TOKEN}` } }, 3);
  const now = (await r.json()) as { exists: boolean; deep?: boolean; played?: boolean };
  // Never swap an edition people may already be playing, or a full one. A smaller edition built by hand
  // (npm run build-edition) gives way to the full one while nobody has played it.
  return { ...now, keep: now.exists && (!!now.deep || now.played !== false) };
}

async function publish(body: string, buckets: Record<string, string>) {
  if (!flag('force')) {
    const now = await published();
    if (now.keep) { log('published meanwhile; keeping it', JSON.stringify(now)); return; }
    if (now.exists) log('replacing the smaller edition nobody has played yet');
  }
  // Lists first: the edition going up is what makes the day live.
  for (const [c, text] of Object.entries(buckets)) log('uploaded', JSON.stringify(await put(`/api/admin/hot/${date}/${c}`, text)));
  log('published', JSON.stringify(await put(`/api/admin/edition/${date}`, body)));
}

async function main() {
  log(`edition ${date}`);
  if (process.env.GITHUB_EVENT_NAME === 'schedule' && t0 < EARLIEST) {
    log(`too early: the night's build starts at ${new Date(EARLIEST).toISOString()} (the Worker's cron starts it)`);
    return;
  }
  if (upload && !flag('force')) {
    const now = await published();
    if (now.keep) { log('already published; use --force to replace', JSON.stringify(now)); return; }
  }
  const saved = loadBuilt();
  if (saved) {
    log(`using the build an earlier run saved (${Object.keys(saved.buckets).join(', ')}); --rebuild to build again`);
    if (upload) await publish(saved.body, saved.buckets);
    return;
  }

  const cache = loadCache();
  if (cache.rules !== RULES_VERSION) {
    for (const e of Object.values(cache.ents)) {
      e.d = 0; // stale: re-sorted below
      // Claude's sorting into a category that's been split up (tech, biz) is asked again.
      if (e.x && CATEGORIES[e.x]?.retired) { delete e.x; delete e.m; }
    }
    cache.rules = RULES_VERSION;
    log(`category rules changed: re-sorting ${Object.keys(cache.ents).length} cached items`);
  }
  log(`cache: ${Object.keys(cache.pages).length} titles, ${Object.keys(cache.ents).length} items`);

  const { views, ids: pageIds } = await readDump(await fetchDump());
  log(`articles with ${MIN_VIEWS}+ views: ${views.size}`);
  const titles = [...views.keys()].filter(eligibleTitle).sort((a, b) => views.get(b)! - views.get(a)!).slice(0, Number(arg('candidates') ?? CANDIDATES));
  log(`candidates: ${titles.length} (down to ${views.get(titles[titles.length - 1])} views)`);

  try {
    await lookupPages(titles, cache, pageIds);
    for (const t of titles) if (cache.pages[t]) cache.pages[t][2] = today;
    const qids = [...new Set(titles.map((t) => cache.pages[t]?.[0]).filter(Boolean))]; // titles over the night's lookup limit wait for a later night
    await lookupEntities(qids, cache);
    await refreshSeasonTags(cache);
    applySeasons(cache);
    // items over the night's lookup limit aren't classified yet: they wait too
    await lookupLabels(qids.filter((q) => cache.ents[q] && (catOf(cache.ents[q]) || cache.ents[q].s?.length) && catOf(cache.ents[q]) !== '!'), cache);
  } finally {
    pruneCache(cache);
    saveCache(cache); // keep what we learned even if a lookup failed
  }

  // Twitch: the day's channels by hours watched (the Worker notes who's live every hour). Without it, no Twitch question.
  const twitch = await twitchDay();
  if (twitch.streamers.length) { await twitchNames(cache); saveCache(cache); }
  log(`twitch: ${twitch.note}`);

  let { lists, ids, items, plainHeat } = buildLists(views, titles, cache, undefined, twitch.streamers);

  // Second sources: what a category's fans are on right now raises those answers' scores (views stay the base).
  const second = flag('no-sources') ? { trends: new Map() as Trends, notes: ['off'] } : await sourceTrends(items, cache);
  const trends = second.trends;
  for (const n of second.notes) log(`sources: ${n}`);
  if (trends?.size) ({ lists, ids, plainHeat } = buildLists(views, titles, cache, undefined, twitch.streamers, trends));

  // In the news: how many of the day's English-language news articles named each item (GDELT), for the in-the-news
  // questions. Without it (GDELT down), the day just asks other categories.
  let news: Map<string, number> | undefined, newsNote = 'not counted';
  try {
    log('news: counting the day in GDELT');
    const counts = await fetchNews(date, gdeltZip, log);
    news = matchNews(counts, newsItems(items, cache, views));
    newsNote = `${counts.files}/96 files, ${counts.articles} articles, ${counts.persons.size} people and ${counts.orgs.size} organizations named, ${news.size} matched to items`;
    log(`news: ${newsNote}`);
    if (counts.files < 48) { log('news: under half the day, left out'); news = undefined; newsNote += ' (under half the day, left out)'; }
    else ({ lists, ids, plainHeat } = buildLists(views, titles, cache, news, twitch.streamers, trends));
  } catch (e) {
    log('news failed:', String(e));
    newsNote = `failed (${String(e)})`;
  }

  // How hot each category is today (its top answers' views), against its usual: a final, an awards night or a death
  // makes one surge, and it's asked that day.
  const heat = Object.fromEntries(Object.entries(lists).map(([c, l]) => [c, plainHeat[c] ?? l!.slice(0, HEAT_TOP).reduce((s, x) => s + x.v, 0)]));
  cache.heat = Object.fromEntries(Object.entries({ ...cache.heat, [date]: heat }).filter(([d]) => d <= date && d > ymd(addDays(day, -HEAT_DAYS))));
  const surge: Record<string, number> = {};
  for (const c of Object.keys(heat)) {
    const x = surgeOf(heat[c], Object.entries(cache.heat).filter(([d]) => d < date).map(([, h]) => h[c]).filter((v) => v != null));
    if (x != null) surge[c] = x;
  }
  saveCache(cache);

  const recent = await recentEditions();

  log('building Pulse and the day list');
  // Wikimedia's top list comes out of the same pipeline as the day file: on a night that's late, the day's own counts.
  const ownTop = () => {
    log("Wikimedia's top list isn't out: taking the top 1,000 from the day's own counts");
    return [...views].sort((a, b) => b[1] - a[1]).slice(0, 1000).map(([article, n]) => ({ article, views: n }));
  };
  const { edition, calls } = await buildEdition(day, UA, ownTop);
  log(`builder made ${calls} requests`);

  // Today's 8 What's Hot categories: a seasonal one in season, what's surging, then the ones asked longest ago. One
  // whose top answers were top answers in the last REPEAT_DAYS days waits.
  const repeats = repeatsOf(Object.fromEntries(Object.entries(lists).map(([c, l]) => [c, l!.map((x) => x.n)])), recent.answers, norm);
  const asked = pickCategories(Object.fromEntries(Object.entries(lists).map(([c, l]) => [c, l!.length])), recent.asked, makeRng(date + 'cats').shuffle, { date, surge, repeats });
  const surging = asked.filter((c) => (surge[c] ?? 0) >= SURGE);
  const waited = [...repeats].filter((c) => (lists[c]?.length ?? 0) >= MIN_LIST && !asked.includes(c));
  log(`What's Hot today: ${asked.join(', ')} (${Object.keys(lists).length} categories, ${Object.keys(recent.asked).length} asked in the last ${ASKED_DAYS} days${surging.length ? `; surging: ${surging.map((c) => `${c} ×${surge[c].toFixed(1)}`).join(', ')}` : ''}${waited.length ? `; waiting, top answers repeat recent days: ${waited.join(', ')}` : ''})`);

  // Claude: on in GitHub Actions when identity federation is set up (or with an API key), or with --claude.
  const useClaude = !flag('no-claude') && (flag('claude') || !!process.env.ANTHROPIC_FEDERATION_RULE_ID || !!process.env.ANTHROPIC_API_KEY);
  if (useClaude) {
    // Items Wikidata left without a category, most-read first, under their most-read title.
    const seen = new Set<string>(), unplaced: { q: string; title: string }[] = [];
    for (const t of titles) {
      const q = cache.pages[t]?.[0];
      if (q && !seen.has(q) && cache.ents[q] && catOf(cache.ents[q]) === '') { seen.add(q); unplaced.push({ q, title: t }); }
    }
    const { changed } = await claudePass(cache, { unplaced, tops: Object.fromEntries(asked.map((c) => [c, ids[c] ?? []])) }, { today, waitMinutes: Math.max(1, Math.min(Number(arg('claude-wait') ?? 45), (beforeRelease(CLAUDE_MARGIN) - Date.now()) / 60e3)), log });
    if (changed) {
      await lookupLabels(Object.keys(cache.ents).filter((q) => catOf(cache.ents[q]) && catOf(cache.ents[q]) !== '!' && cache.ents[q].l == null), cache).catch((e) => log('labels failed:', String(e)));
      applySeasons(cache); // Claude may have sorted one into people
      ({ lists, ids, plainHeat } = buildLists(views, titles, cache, news, twitch.streamers, trends));
    }
    saveCache(cache);
  } else log('Claude pass off (no credentials; use --claude to run it with an `ant auth login` profile)');
  const deep: Record<string, DeepList> = {};
  const buckets: Record<string, string> = {};
  for (const c of asked) {
    // Only answers that can be typed count: the size sets the tiers and is the number the review shows.
    const items = lists[c] && reachableHot(c, lists[c]!);
    if (!items || items.length < 6) continue;
    deep[c] = { size: items.length, top: items.slice(0, TOP) };
    const ranked = prepHot({ [c]: items })[c];
    buckets[c] = Object.entries(hotKeyBuckets(ranked)).map(([b, keys]) => `${b}\t${JSON.stringify(keys)}`).join('\n');
  }

  edition.deep = deep;

  // Report: sizes and the top of each list, to eyeball before (or after) it goes out.
  const report = [`## Edition ${date}`, '', `What's Hot asks: ${asked.join(', ')}`, '', '| Category | Today | Last asked | Heat | Entries | Top 5 | Last |', '|---|---|---|---|---|---|---|',
    ...Object.entries(lists).sort((a, b) => b[1]!.length - a[1]!.length).map(([c, l]) => `| ${c}${CATEGORIES[c]?.season ? ' (seasonal)' : ''} | ${asked.includes(c) ? '✓' : ''} | ${recent.asked[c] ? `${recent.asked[c]}d ago` : ''}${repeats.has(c) ? ' (repeats)' : ''} | ${surge[c] != null ? `×${surge[c].toFixed(2)}` : ''} | ${l!.length} | ${l!.slice(0, 5).map((x) => `${x.n} (${x.v})`).join(', ')} | ${l![l!.length - 1]?.v} ${CATEGORIES[c]?.news ? 'stories' : CATEGORIES[c]?.source === 'twitch' ? 'hours watched' : trends.get(c)?.size ? 'views × trend' : 'views'} |`),
    '', `Claude: ${useClaude ? CLAUDE_MODEL : 'off'}${cache.pending ? ` (batch ${cache.pending.id} pending)` : ''}`, `Pulse ${edition.pulse.length} · day list ${Object.values(edition.hot).flat().length}`,
    `In the news (GDELT): ${newsNote}`, `Twitch: ${twitch.note}`, ...second.notes.map((n) => `Second source: ${n}`), `Took ${((Date.now() - t0) / 60e3).toFixed(1)} min`].join('\n');
  console.log('\n' + report + '\n');
  if (process.env.GITHUB_STEP_SUMMARY) writeFileSync(process.env.GITHUB_STEP_SUMMARY, report + '\n', { flag: 'a' });

  const body = JSON.stringify(edition);
  saveBuilt(body, buckets);
  log(`edition ${(body.length / 1024).toFixed(0)} KB, keys ${(Object.values(buckets).reduce((s, x) => s + x.length, 0) / 1024 / 1024).toFixed(1)} MB`);
  if (upload) await publish(body, buckets);
}

main().catch((e) => { console.error(e); process.exit(1); });
