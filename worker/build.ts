// Builds one day's Scoop edition from Wikimedia pageviews + Wikidata.
// Subrequest budget per run: the Workers free plan allows 50. The fixed part (top list + Wikidata) uses
// about 15; Spike Watch's per-topic series fill the rest, stopping at SUBREQUESTS.
const SUBREQUESTS = 48;
/** Spike Watch asks up to CAPS.spike (6) questions. */
const SPIKES_WANTED = CAPS.spike;
/** Spike stories are drawn from this many of the day's top stories, so their ranks spread out. */
const SPIKE_POOL = 100;
/**
 * At most this many spikes come first from what's trending on Google (the nightly job passes those articles in), so
 * one kind of story (game days trend a lot) can't take the whole section.
 */
const TRENDING_SPIKES = 3;
/** A clear spike: the month's peak at least this many times its first 10 days' median. */
const SPIKE_SHARP = 4;

import type { Edition, HotItem, PulseItem, SpikeItem } from '../shared/types';
import { makeRng } from '../shared/rng';
import { CAPS } from '../shared/game';
import { CATEGORIES, OCC_CAT, TYPE_CAT, WEAK_OCC_CAT, byDescription } from '../shared/categories';
export type { Edition, HotItem, PulseItem, SpikeItem };

/** A What's Hot category (shared/categories.ts). */
export type Cat = string;

const WM = 'https://wikimedia.org/api/rest_v1/metrics/pageviews';
const NAMESPACES = new Set(['Special', 'Wikipedia', 'File', 'Portal', 'Help', 'Template', 'Category', 'Talk', 'User', 'Draft', 'Module', 'MediaWiki', 'Main_Page']);
const SKIP_TITLE = /^(Main_Page|-|List_of_|Lists_of_|Deaths_in_|\d{4}$|\d{4}_in_|(January|February|March|April|May|June|July|August|September|October|November|December)_\d{1,2}$)/;
// Adult sites and terms that show up in the daily top list.
const BLOCK = /^(XXX.*|XNXX|XHamster|Pornhub|Pornography|Sex|Sexual_intercourse|Beeg|XVideos|OnlyFans|Mia_Khalifa|Bonnie_Blue|\.xxx|Cleavage.*|Orgasm|Masturbation)$/i;
// Violent or tragic events make for a bad game. Skip them by title and by Wikidata type.
const GRIM_TITLE = /(shooting|massacre|murder|killing_of|death_of|disappearance_of|bombing|attack|assassination|stabbing|war_crime|genocide)/i;
// Adult performers and films, by Wikidata occupation / type: kept out like the BLOCK titles.
// Occupations: pornographic film actor, AV actress, erotic photography model, fetish model,
// pornographic film director, pornographic film producer. Type: pornographic film.
const ADULT_OCCUPATIONS = new Set(['Q488111', 'Q1079215', 'Q3286043', 'Q8193763', 'Q17456089', 'Q17456111']);
const ADULT_TYPES = new Set(['Q185529']);
const GRIM_TYPES = new Set(['Q21480300', 'Q2223653', 'Q132821', 'Q149086', 'Q3882219', 'Q2252077', 'Q1139665', 'Q13418847', 'Q750215', 'Q217327', 'Q41397', 'Q7283']);

// Categories come from Wikidata: a person's occupation, anything else's type (shared/categories.ts).
const PULSE_TAG = (c: Cat) => CATEGORIES[c]?.tag ?? 'In the news';

interface Article { article: string; views: number }
export interface Entity { label?: string; aliases: string[]; p31: string[]; p106: string[]; /** English description, "American actress and singer". */ desc?: string }

function ymd(d: Date) {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}-${String(d.getUTCDate()).padStart(2, '0')}`;
}
function addDays(d: Date, n: number) { const x = new Date(d); x.setUTCDate(x.getUTCDate() + n); return x; }
const slash = (d: Date) => ymd(d).replace(/-/g, '/');
const compact = (d: Date) => ymd(d).replace(/-/g, '');

export class Fetcher {
  calls = 0;
  constructor(private ua: string) {}
  async json<T>(url: string, tries = 2): Promise<T> {
    for (let i = 0; ; i++) {
      this.calls++;
      const r = await fetch(url, { headers: { 'User-Agent': this.ua, 'Api-User-Agent': this.ua, accept: 'application/json' } });
      if (r.ok) return r.json() as Promise<T>;
      if (r.status === 404) throw new NotFound(url);
      if (i + 1 >= tries || (r.status !== 429 && r.status < 500)) throw new Error(`${r.status} ${url}`);
      await new Promise((res) => setTimeout(res, 1500));
    }
  }
}
export class NotFound extends Error {}

async function topArticles(f: Fetcher, day: Date): Promise<Article[]> {
  const j = await f.json<{ items: { articles: Article[] }[] }>(`${WM}/top/en.wikipedia/all-access/${slash(day)}`);
  return j.items[0].articles;
}

export function eligibleTitle(t: string) {
  const ns = t.includes(':') ? t.slice(0, t.indexOf(':')) : '';
  if (ns && NAMESPACES.has(ns)) return false;
  return !SKIP_TITLE.test(t) && !BLOCK.test(t) && !GRIM_TITLE.test(t);
}

// title -> QID, following redirects
async function qids(f: Fetcher, titles: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let i = 0; i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50);
    const url = `https://en.wikipedia.org/w/api.php?action=query&prop=pageprops&ppprop=wikibase_item&redirects=1&format=json&formatversion=2&titles=${encodeURIComponent(batch.map((t) => t.replace(/_/g, ' ')).join('|'))}`;
    const j = await f.json<any>(url);
    const step = new Map<string, string>();
    for (const n of j.query?.normalized ?? []) step.set(n.from, n.to);
    for (const r of j.query?.redirects ?? []) step.set(r.from, r.to);
    const byTitle = new Map<string, string>();
    for (const p of j.query?.pages ?? []) if (p.pageprops?.wikibase_item) byTitle.set(p.title, p.pageprops.wikibase_item);
    for (const t of batch) {
      let k = t.replace(/_/g, ' ');
      for (let hop = 0; hop < 3 && step.has(k); hop++) k = step.get(k)!;
      const q = byTitle.get(k);
      if (q) out.set(t, q);
    }
  }
  return out;
}

async function entities(f: Fetcher, ids: string[]): Promise<Map<string, Entity>> {
  const out = new Map<string, Entity>();
  const claimIds = (c: any[] | undefined) => (c ?? []).map((x) => x.mainsnak?.datavalue?.value?.id).filter(Boolean) as string[];
  for (let i = 0; i < ids.length; i += 50) {
    const url = `https://www.wikidata.org/w/api.php?action=wbgetentities&ids=${ids.slice(i, i + 50).join('|')}&props=labels|aliases|claims&languages=en&format=json`;
    const j = await f.json<any>(url);
    for (const [id, e] of Object.entries<any>(j.entities ?? {})) {
      out.set(id, {
        label: e.labels?.en?.value,
        aliases: (e.aliases?.en ?? []).map((a: any) => a.value).slice(0, 8),
        p31: claimIds(e.claims?.P31),
        p106: claimIds(e.claims?.P106),
      });
    }
  }
  return out;
}

export function classify(e: Entity | undefined): { cat?: Cat; grim: boolean } {
  if (!e) return { grim: false };
  if (e.p31.some((t) => GRIM_TYPES.has(t) || ADULT_TYPES.has(t))) return { grim: true };
  if (e.p106.some((o) => ADULT_OCCUPATIONS.has(o))) return { grim: true };
  if (e.p31.includes('Q5')) {
    // A description that names none of the categories their occupations fit: known for something else, left for Claude.
    const cats = [...new Set([...e.p106.map((o) => OCC_CAT[o]), ...e.p106.map((o) => WEAK_OCC_CAT[o])].filter(Boolean))];
    const cat = e.desc ? byDescription(e.desc, cats) : cats[0];
    return cat ? { cat, grim: false } : { grim: false };
  }
  for (const t of e.p31) if (TYPE_CAT[t]) return { cat: TYPE_CAT[t], grim: false };
  return { grim: false };
}

async function series(f: Fetcher, title: string, start: Date, end: Date): Promise<number[] | null> {
  try {
    const j = await f.json<{ items: { views: number }[] }>(
      `${WM}/per-article/en.wikipedia/all-access/user/${encodeURIComponent(title)}/daily/${compact(start)}00/${compact(end)}00`,
    );
    return j.items.map((x) => x.views);
  } catch (e) {
    if (e instanceof NotFound) return null;
    throw e;
  }
}

const median = (a: number[]) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)] || 1; };

/**
 * `budget` caps outside requests: the Workers free plan allows 50 per run; the nightly job has no cap. `trending`:
 * articles trending on Google today (the nightly job), tried first for Spike Watch.
 */
/** `trending`: articles trending on Google, tried first for Spike. `avoid`: recent editions' Spike stories, not picked again. */
export async function buildEdition(day: Date, ua: string, budget = SUBREQUESTS, opts: { trending?: Set<string>; avoid?: Set<string> } = {}): Promise<{ edition: Edition; calls: number }> {
  const f = new Fetcher(ua);
  const start = addDays(day, -30);

  // 1. The day's top list. Every section plays from it, so every answer has a rank on the same list.
  const top = await topArticles(f, day);
  const pool = top.filter((a) => eligibleTitle(a.article)).slice(0, 320);

  // 2. Wikidata for everything we might use.
  const allTitles = pool.map((a) => a.article);
  const q = await qids(f, allTitles);
  const ents = await entities(f, [...new Set(q.values())]);
  const info = (t: string) => {
    const id = q.get(t);
    const e = id ? ents.get(id) : undefined;
    return { e, ...classify(e) };
  };
  const display = (t: string, e?: Entity) => { const n = e?.label || t.replace(/_/g, ' '); return n.charAt(0).toUpperCase() + n.slice(1); };

  // 3. What's Hot lists and Pulse topics.
  const hot: Record<string, HotItem[]> = {};
  const pulse: PulseItem[] = [];
  for (const a of pool) {
    const { e, cat, grim } = info(a.article);
    if (grim) continue;
    const n = display(a.article, e);
    if (cat) {
      const aliases = [...new Set([a.article.replace(/_/g, ' ').replace(/\s*\(.*?\)\s*/g, ''), ...(e?.aliases ?? [])])].filter((x) => x && x !== n);
      (hot[cat] ??= []).push(aliases.length ? { n, v: a.views, a: aliases } : { n, v: a.views });
    }
    if (pulse.length < 120 && (cat || pulse.length < 60)) pulse.push({ n, s: a.article, v: a.views, t: cat ? PULSE_TAG(cat) : 'In the news' });
  }
  for (const k of Object.keys(hot)) if (hot[k].length < 6) delete hot[k];

  // 4. Spike Watch: stories from the day's top list (players name them and score by how near their
  //    answer ranks), shuffled so their ranks spread out; keep the ones with a clear spike in the month.
  //    Stories trending on Google go first (from anywhere on the list), up to TRENDING_SPIKES of them.
  //    There's always news, so a day always gets SPIKES_WANTED: short of clear spikes, the rest of the list is
  //    tried, then the sharpest spikes found fill in, then (last) stories from recent editions.
  const fresh = (a: Article) => !opts.avoid?.has(a.article);
  const usable = (a: Article) => !info(a.article).grim && q.has(a.article);
  const trending = opts.trending ?? new Set<string>();
  const rng = makeRng(ymd(day) + 'spikes');
  const searched = rng.shuffle(pool.filter((a) => trending.has(a.article) && usable(a) && fresh(a)));
  const cands = rng.shuffle(pool.slice(0, SPIKE_POOL).filter((a) => usable(a) && fresh(a)));
  const deeper = rng.shuffle(pool.slice(SPIKE_POOL).filter((a) => usable(a) && fresh(a)));
  const recent = rng.shuffle(pool.filter((a) => usable(a) && !fresh(a)));
  const spike: SpikeItem[] = [];
  const tried = new Set<string>();
  /** Every month of views looked at, with how sharp its spike is (peak over the first 10 days' median). */
  const seen: { a: Article; d: number[]; sharp: number }[] = [];
  const add = (a: Article, d: number[]) => spike.push({ n: display(a.article, info(a.article).e), s: a.article, d, v: a.views });
  // Each candidate costs one request (two on a retry): keep going until there are enough spikes or the budget is spent.
  const tryAll = async (list: Article[], want: number, sharp = SPIKE_SHARP) => {
    for (const a of list) {
      if (spike.length >= want || f.calls + 2 > budget) break;
      if (tried.has(a.article)) continue;
      tried.add(a.article);
      const d = await series(f, a.article, start, day);
      if (!d || d.length < 25) continue;
      const x = { a, d, sharp: Math.max(...d) / median(d.slice(0, 10)) };
      seen.push(x);
      if (x.sharp >= sharp) add(a, d);
    }
  };
  /** Short of clear spikes: the sharpest of those looked at fill in. */
  const fill = (from: (a: Article) => boolean) => {
    const picked = new Set(spike.map((x) => x.s));
    for (const x of seen.filter((x) => !picked.has(x.a.article) && from(x.a)).sort((p, r) => r.sharp - p.sharp)) {
      if (spike.length >= SPIKES_WANTED) break;
      add(x.a, x.d);
    }
  };
  await tryAll(searched, Math.min(TRENDING_SPIKES, SPIKES_WANTED));
  await tryAll(cands, SPIKES_WANTED);
  await tryAll(deeper, SPIKES_WANTED);
  fill(fresh);
  if (spike.length < SPIKES_WANTED) {
    await tryAll(recent, SPIKES_WANTED, Infinity); // looked at only, for fill
    fill(() => true);
  }

  const first = pool[0];
  const edition: Edition = {
    date: ymd(day),
    spikeStart: ymd(start),
    top: { n: display(first.article, info(first.article).e), v: first.views },
    hot,
    pulse,
    spike,
  };
  return { edition, calls: f.calls };
}

export { ymd, addDays };
