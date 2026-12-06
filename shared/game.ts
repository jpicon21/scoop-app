// The game rules, shared by the app (to play) and the Worker (to replay and score submitted runs).
// Everything here must be deterministic: same edition + same answers = same score.
import { MODE_IDS } from './types';
import type { Edition, HotItem, HotKey, HotMatch, Mode, PulseItem, RunEnd, RunEntry, RunLog, RunOption } from './types';
import { lev, norm, short } from './format';
import { makeRng } from './rng';
import { CATEGORIES } from './categories';

/* ---------------------------------------------------------------- scoring
 * Every right answer is worth one of 10 / 25 / 35 / 50 / 75 (75 is The Scoop). What sets it depends on the section:
 *   What's Hot  share of the category: #1 in the category is The Scoop (75); the rest score by how far
 *               up the category's list they are as a percentage (top 0.1% = 50, 1% = 35, 20% = 25,
 *               anywhere else on the list = 10), so tiers stay in proportion however long the list is.
 *   Pulse       the streak itself: each right guess is worth its place in the current run of right
 *               guesses (ladderValue): the 1st is 10, the 2nd and 3rd 25, the 4th and 5th 35, the 6th and
 *               7th 50, and the 8th on is The Scoop (75). 10 questions; 10 for 10 is 455.
 * What's Hot has no streaks: each answer stands alone. A wrong answer scores 0 and the run goes on until every
 * question is answered. A game has no bonus; every question right in both on the same day adds PERFECT_BONUS to the
 * edition. (Spike Watch, a third game scored by how near the named story ranked, was retired Dec 5, 2026.)
 */
/**
 * Value tiers. `hot` is the share of a What's Hot category (from the top) that earns `min` (0: only #1);
 * `run` how many right in a row a Pulse guess needs. The Scoop is #1 in a What's Hot category and the 8th right in
 * a row (and on) in Pulse.
 */
export const TIERS = [
  { min: 75, icon: '📣', name: 'The Scoop', hot: 0, run: 8 },
  { min: 50, icon: '🚨', name: 'Breaking', hot: 0.001, run: 6 },
  { min: 35, icon: '📡', name: 'Exclusive', hot: 0.01, run: 4 },
  { min: 25, icon: '📺', name: 'Headline', hot: 0.2, run: 2 },
  { min: 10, icon: '📻', name: 'Bulletin', hot: 1, run: 1 },
] as const;
export type Tier = (typeof TIERS)[number];
/** The top tier, in both games: #1 in the category, the 8th right in a row and on. */
export const SCOOP = TIERS[0];
/** The tiers a section can award, best first. */
export const tiersFor = (m: Mode): readonly Tier[] => TIERS.filter((t) => (m === 'hot' ? t.hot : t.run) != null);
/** Most a single question in a game is worth: 75 (The Scoop) in each. */
export const maxPoints = (m: Mode) => tiersFor(m)[0].min;
/** The tier for a question's value (not counting What's Hot's streak bonus). */
export const tierFor = (value: number): Tier => TIERS.find((t) => value >= t.min) ?? TIERS[TIERS.length - 1];
/** Pulse: what the `inRow`-th right guess in a row is worth. 10, 25, 25, 35, 35, 50, 50, then 75 from the 8th on. */
export const ladderValue = (inRow: number) => (TIERS.find((t) => t.run != null && inRow >= t.run) ?? TIERS[TIERS.length - 1]).min;

/** What earns a tier in each section, for the legend: "#1 in the category", "8th+ in a row", ... */
export function tierRule(m: Mode, t: Tier): string {
  const i = TIERS.indexOf(t), prev = i ? TIERS[i - 1] : null;
  if (m === 'hot') return t.hot == null ? '' : t.hot === 0 ? 'The Scoop: #1 in the category' : t.hot >= 1 ? 'Anywhere else on the list' : i === 1 ? `Top ${+(t.hot * 100).toFixed(1)}% (at least #2–${1 + HOT_SECOND})` : `Top ${+(t.hot * 100).toFixed(1)}% of the category`;
  if (t.run == null) return '';
  if (!prev || prev.run == null) return `${ordinal(t.run)}${t.run >= CAPS.pulse ? '' : '+'} in a row`;
  const to = prev.run - 1;
  return to === t.run ? `${ordinal(t.run)} in a row` : `${ordinal(t.run)}–${ordinal(to)} in a row`;
}
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

/** Only Pulse has streaks (its values climb with them); What's Hot scores each answer alone. */
export const hasStreak = (m: Mode) => m === 'pulse';

/** The day's most-read list: every topic in the edition, views high to low. */
const lists = new WeakMap<Edition, number[]>();
export function dayList(edition: Edition): number[] {
  let l = lists.get(edition);
  if (!l) {
    const seen = new Map<string, number>();
    for (const items of Object.values(edition.hot)) for (const x of items) seen.set(x.n, Math.max(seen.get(x.n) ?? 0, x.v));
    for (const x of edition.pulse) seen.set(x.n, Math.max(seen.get(x.n) ?? 0, x.v));
    l = [...seen.values()].sort((a, b) => b - a);
    lists.set(edition, l);
  }
  return l;
}
/** Where a view count would rank on the day's list (1 = most read). */
export const rankOn = (edition: Edition, views: number) => 1 + dayList(edition).filter((v) => v > views).length;
/** How many answers the tier under The Scoop always holds (#2 to #5), however short the list. */
export const HOT_SECOND = 4;
/**
 * What's Hot: the lowest rank in a category of `size` entries that still earns each tier. #1 alone is The
 * Scoop; each tier after reaches at least one rank further than the last, so short lists still have every tier.
 * The tier under The Scoop always holds HOT_SECOND answers (#2 to #5), however short the list: with only #2 in it,
 * #1 would be barely worth more than the next answer down. (A list too short for that keeps a rank for each tier.)
 */
export function hotCuts(size: number): number[] {
  const cuts: number[] = [];
  const tiers = tiersFor('hot');
  for (const [i, t] of tiers.entries()) {
    const prev = cuts[cuts.length - 1] ?? 0, share = t.hot ?? 1;
    // The second tier's floor: HOT_SECOND answers, less only where that would leave a lower tier without a rank.
    const floor = i === 1 ? Math.min(1 + HOT_SECOND, size - (tiers.length - 2)) : 0;
    cuts.push(share === 0 ? 1 : share >= 1 ? Infinity : Math.max(prev + 1, floor, Math.ceil(size * share)));
  }
  return cuts;
}
/** What's Hot: value of naming the story ranked `rank` in a category of `size` entries (#1 = The Scoop, 75; never under 10). */
export const hotValue = (rank: number, size: number) => {
  const cuts = hotCuts(size);
  return tiersFor('hot')[cuts.findIndex((c) => rank <= c)].min;
};

/** Questions per game. A perfect edition is 8 + 10 = 18. */
export const CAPS: Record<Mode, number> = { hot: 8, pulse: 10 };
export const EDITION_CAP = CAPS.hot + CAPS.pulse;
/** A game's question count on a given day: Pulse's is smaller on an edition with too few topics. */
export const capFor = (edition: Edition, m: Mode) => (m === 'hot' ? CAPS.hot : Math.min(CAPS.pulse, edition.pulse.length - 1));
/** Best possible What's Hot run: The Scoop every time. 8 x 75 = 600. */
export const HOT_MAX = CAPS.hot * maxPoints('hot');
/** Best Pulse run: n right in a row on the ladder. 10 for 10 = 455. */
export const ladderMax = (n: number) => Array.from({ length: n }, (_, i) => ladderValue(i + 1)).reduce((a, b) => a + b, 0);
/** "Front Page" bonus for a perfect edition: every question right in both games on the same day. */
export const PERFECT_BONUS = 150;
/** Bonus for one day, given how each game's run ended (null = not played; anything else, like an old Spike run, is ignored). */
export const editionBonus = (ends: Partial<Record<string, RunEnd | null | undefined>>) =>
  MODE_IDS.every((m) => ends[m] === 'clear') ? PERFECT_BONUS : 0;

/**
 * A perfect day, used to size the newsroom titles: The Scoop on every What's Hot question (600), 10 for 10 in Pulse
 * (455), plus the Front Page bonus (150): 1,205.
 */
export const EDITION_PAR = HOT_MAX + ladderMax(CAPS.pulse) + PERFECT_BONUS;

/** Newsroom titles for a day's edition total: fixed shares of EDITION_PAR, rounded to 50. */
const r50 = (f: number) => Math.round((EDITION_PAR * f) / 50) * 50;
export const RANKS = [
  { min: r50(0.85), name: 'Editor-in-Chief', icon: '👑' },
  { min: r50(0.7), name: 'Editor', icon: '🖋️' },
  { min: r50(0.55), name: 'Columnist', icon: '📝' },
  { min: r50(0.4), name: 'Correspondent', icon: '🌍' },
  { min: r50(0.25), name: 'Reporter', icon: '🎙️' },
  { min: r50(0.1), name: 'Stringer', icon: '✏️' },
  { min: 0, name: 'Intern', icon: '☕' },
] as const;
/** A title: the points it starts at (and, for the top one, the most it goes to), its name and icon, and a line set in italics after the name (`note`). */
export interface Rank { min: number; max?: number; name: string; icon: string; note?: string }
/** A ladder of titles, highest first. */
export type Ladder = readonly Rank[];
export const rankFor = (points: number, ladder: Ladder = RANKS): Rank => ladder.find((r) => points >= r.min) ?? ladder[ladder.length - 1];
export const rankRange = (r: Rank, ladder: Ladder = RANKS) => {
  const i = ladder.indexOf(r);
  if (i === 0) return r.max == null ? `${r.min}+` : r.max > r.min ? `${r.min}–${r.max}` : `${r.min}`; // the levels' top runs to a perfect score
  return r.min === ladder[i - 1].min - 1 ? `${r.min}` : `${r.min}–${ladder[i - 1].min - 1}`;
};

/** The most a section can score with `cap` questions: a perfect score. */
const bestOf = (m: Mode, cap: number) => (m === 'pulse' ? ladderMax(cap) : cap * maxPoints(m));
/** The most a game can score that day, a perfect score: 600 and 455 on a full day. */
export const sectionMax = (edition: Edition, m: Mode) => bestOf(m, capFor(edition, m));
/**
 * The levels for one section's points on a day (`edition`; a full day's without it), highest first: a newsroom
 * surname and their job (`note`, set in italics). Each section's levels start at set points on a full day (LEVELS):
 *   What's Hot  📸 Olsen (Intern) 0–150, 👠 Bradshaw (Columnist) 151–250, 🐢 O'Neil (Reporter) 251–350,
 *               📺 Burgundy (Anchor) 351–499, 🕷️ Jameson (Editor-in-Chief) 500–600
 *   Pulse       Intern 0–50, Columnist 51–150, Reporter 151–250, Anchor 251–349, Editor-in-Chief 350–455
 * A short day (fewer questions) starts each at the same share of its own perfect score. The credit line is on the
 * privacy page.
 */
export const LEVELS: Record<Mode, { columnist: number; reporter: number; anchor: number; editor: number }> = {
  hot: { columnist: 151, reporter: 251, anchor: 351, editor: 500 },
  pulse: { columnist: 51, reporter: 151, anchor: 251, editor: 350 },
};
export const deskLadder = (m: Mode, edition?: Edition): Ladder => {
  const full = bestOf(m, CAPS[m]), best = bestOf(m, edition ? capFor(edition, m) : CAPS[m]);
  const at = (points: number) => Math.round((best * points) / full);
  const l = LEVELS[m];
  const ladder: Rank[] = [
    { min: at(l.editor), max: best, name: 'Jameson', note: 'Editor-in-Chief', icon: '🕷️' },
    { min: at(l.anchor), name: 'Burgundy', note: 'Anchor', icon: '📺' },
    { min: at(l.reporter), name: "O'Neil", note: 'Reporter', icon: '🐢' },
    { min: at(l.columnist), name: 'Bradshaw', note: 'Columnist', icon: '👠' },
    { min: 0, name: 'Olsen', note: 'Intern', icon: '📸' },
  ];
  // A very short day can bring titles together: from the top down, keep each only if it's below the one kept above.
  const out: Rank[] = [];
  for (const r of ladder) if (!out.length || r.min < out[out.length - 1].min) out.push(r);
  return out;
};

/* ---------------------------------------------------------------- What's Hot */
export const HOT_SECONDS = 25;
/** What's Hot categories (shared/categories.ts), as a short plural for "#1 in movies". */
export const HOT_NOUNS: Record<string, string> = Object.fromEntries(Object.entries(CATEGORIES).map(([k, c]) => [k, c.noun]));
/** Each What's Hot category's question. */
/** Where a category's answers come from, for "\"X\" wasn't ___". */
export const hotListName = (cat: string) => (CATEGORIES[cat]?.news ? "in yesterday's news" : CATEGORIES[cat]?.source === 'twitch' ? "on yesterday's most-watched list" : "on yesterday's most-read list");
export const HOT_QUESTIONS: Record<string, string> = Object.fromEntries(Object.entries(CATEGORIES).map(([k, c]) => [k, c.q]));
/** Under each category's question while it's open: what counts as an answer, and what scores. */
export const HOT_HELP: Record<string, string | undefined> = Object.fromEntries(Object.entries(CATEGORIES).map(([k, c]) => [
  k, c.help && (c.news
    ? `${c.help} The more news stories named them yesterday, the more points.`
    : c.source === 'twitch'
      ? `${c.help} The more hours people watched them yesterday, the more points.`
      : `${c.help} The more people read about ${c.people ? 'them' : 'it'} yesterday, the more points.`),
]));

export interface HotEntry extends HotItem { rank: number; keys: string[] }
export type HotLists = Record<string, HotEntry[]>;
const PEOPLE = new Set(Object.keys(CATEGORIES).filter((k) => CATEGORIES[k].people));

/** Ranks each category and builds match keys (name, aliases, and unique last names for people). */
export function prepHot(hot: Record<string, HotItem[]>): HotLists {
  const out: HotLists = {};
  for (const [k, raw] of Object.entries(hot)) {
    const list = [...raw].sort((x, y) => y.v - x.v).map((it, i) => ({
      ...it, rank: i + 1, keys: [it.n, ...(it.a || [])].map(norm).filter(Boolean),
    }));
    if (PEOPLE.has(k)) {
      const byLast: Record<string, HotEntry[]> = {};
      for (const it of list) {
        const ln = norm(it.n.split(' ').pop()!);
        if (ln.length >= 4) (byLast[ln] ||= []).push(it);
      }
      for (const arr of Object.values(byLast)) if (arr.length === 1) arr[0].keys.push(norm(arr[0].n.split(' ').pop()!));
    }
    out[k] = list;
  }
  return out;
}

/**
 * The day's categories, in order (round i asks order[i % order.length]), with each one's list for the
 * app (the whole list on older editions, the top few on deep ones) and its full size, which sets the tiers.
 */
export function hotStart(edition: Edition) {
  const deep = edition.deep;
  const hot = prepHot(deep ? Object.fromEntries(Object.entries(deep).map(([k, d]) => [k, d.top])) : edition.hot);
  const sizes: Record<string, number> = Object.fromEntries(Object.keys(hot).map((k) => [k, deep ? deep[k].size : hot[k].length]));
  const order = makeRng(edition.date + 'hot').shuffle(Object.keys(hot).filter((k) => HOT_QUESTIONS[k] && sizes[k] >= 6));
  return { hot, order, sizes };
}

/**
 * For review: the most-read answers in the category (plus yours), with their rank in the category and value.
 * `limit` caps the count; `maxRank` stops at a rank on the day's list; `size` is the category's full length;
 * `mine` is your answer when it's further down than `list` reaches (deep editions).
 */
export function hotOptions(edition: Edition, list: HotEntry[], o: { picked?: string; limit?: number; maxRank?: number; size?: number; mine?: HotMatch | null } = {}): RunOption[] {
  const { picked, limit = 5, maxRank = Infinity, size = list.length } = o;
  const top: { n: string; rank: number }[] = list.slice(0, limit).filter((it) => rankOn(edition, it.v) <= maxRank);
  const mine = picked ? top.find((x) => x.n === picked) ?? list.find((x) => x.n === picked) ?? (o.mine?.n === picked ? o.mine : undefined) : undefined;
  if (mine && !top.includes(mine)) top.push(mine);
  return top.map((it) => ({ n: it.n, note: `#${it.rank}`, pts: hotValue(it.rank, size), right: true, picked: it === mine }));
}

/** An exact match only (name, alias or unique last name, ignoring case and accents): no typo allowance. */
export function exactHot<T extends { keys: string[] }>(list: T[], input: string): T | null {
  const q = norm(input);
  return q ? list.find((it) => it.keys.includes(q)) ?? null : null;
}

/** Exact key match first, then a small typo allowance on longer answers. */
export function matchHot<T extends { keys: string[] }>(list: T[], input: string): T | null {
  const q = norm(input);
  if (!q) return null;
  for (const it of list) if (it.keys.includes(q)) return it;
  return typoOf(list, input)?.it ?? null;
}
/** A small typo: both 5+ characters, 1 edit apart (2 when the answer is 9+). Lengths more than 2 apart can't be. */
const near = (q: string, k: string) => k.length >= 5 && Math.abs(k.length - q.length) <= 2 && lev(q, k) <= (k.length >= 9 ? 2 : 1);
/** The first entry (best rank first) a guess is a small typo of, and which of its keys. */
export function typoOf<T extends { keys: string[] }>(list: T[], input: string): { it: T; k: string } | null {
  const q = norm(input);
  if (q.length < 5) return null;
  for (const it of list) for (const k of it.keys) if (near(q, k)) return { it, k };
  return null;
}

/** How alike a guess is to an answer's key, 0 to 1: the share of letters right (1 − edits / the longer length), on normalized text. */
export const likeness = (q: string, k: string) => { const n = Math.max(q.length, k.length); return n ? 1 - lev(q, k) / n : 1; };
/** "Did you mean": a typo at least this alike to what it's a typo of gets the answer filled in, for the player to file. */
export const SUGGEST_AT = 0.8;
/** Whether a guess is close enough to the key it's a typo of (`k`) to suggest that answer. */
export const suggests = (input: string, k: string | undefined) => !!k && likeness(norm(input), k) >= SUGGEST_AT;

/** The fewest edits that turn `q` into a run of letters somewhere inside `k`: 0 when `k` contains `q`. */
export function editsWithin(q: string, k: string): number {
  // Edit distance where the match may start and end anywhere in k (a free prefix and suffix).
  let prev: number[] = new Array(k.length + 1).fill(0), cur: number[] = new Array(k.length + 1);
  for (let i = 1; i <= q.length; i++) {
    cur[0] = i;
    for (let j = 1; j <= k.length; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (q[i - 1] === k[j - 1] ? 0 : 1));
    [prev, cur] = [cur, prev];
  }
  return Math.min(...prev);
}
/** "Did you mean" for part of a longer answer: at least this many letters, and typos only from PART_TYPO_MIN up. */
export const PART_MIN = 5;
export const PART_TYPO_MIN = 8;
/**
 * The answer a guess is part of: one of its keys includes what was typed ("uk championship" in "2026 UK
 * Championship"), forgiving typos in longer guesses as long as it's 80% right ("uk champoinship" too). The fewest
 * typos wins, then the answer the guess covers most of, then list order (best-ranked or most-read first).
 * Only for suggesting: a part of a name is never filed as the answer.
 */
export function partOf<T extends { keys: string[] }>(list: T[], input: string): { it: T; k: string } | null {
  const q = norm(input);
  if (q.length < PART_MIN) return null;
  /** The key with the fewest typos (up to `most`), then the most covered, then the first. */
  const pick = (most: number, edits: (k: string) => number) => {
    let best: { it: T; k: string; d: number; cover: number } | null = null;
    for (const it of list)
      for (const k of it.keys) {
        if (k.length <= q.length) continue; // the same length or shorter is a typo, not a part (typoOf)
        const d = edits(k);
        if (d > most) continue;
        const cover = q.length / k.length;
        if (!best || d < best.d || (d === best.d && cover > best.cover)) best = { it, k, d, cover };
      }
    return best && { it: best.it, k: best.k };
  };
  // A plain "includes" first: quick over a whole category, and no typo can beat it.
  const exact = pick(0, (k) => (k.includes(q) ? 0 : 1));
  if (exact || q.length < PART_TYPO_MIN) return exact;
  const most = Math.floor(q.length * (1 - SUGGEST_AT) + 1e-9);
  // Each typo spoils at most 2 of the guess's letter pairs, so a key missing more than that can't be a match:
  // skip the costly edit count for it.
  const pairs = Array.from({ length: q.length - 1 }, (_, i) => q.slice(i, i + 2));
  return pick(most, (k) => (pairs.filter((p) => k.includes(p)).length < pairs.length - 2 * most ? most + 1 : editsWithin(q, k)));
}

/**
 * A deep edition's whole category from its key buckets (as /api/hot/list sends them), best rank first: one entry per
 * rank with all its keys. For the app's own searching ("Did you mean", the review); the server still judges guesses.
 */
export function listFromBuckets(buckets: HotKey[][]): HotEntry[] {
  const by = new Map<number, HotEntry>();
  for (const b of buckets)
    for (const [k, rank, n, v] of b) {
      const e = by.get(rank);
      if (e) e.keys.push(k);
      else by.set(rank, { n, v, rank, keys: [k] });
    }
  return [...by.values()].sort((x, y) => x.rank - y.rank);
}

/**
 * How a What's Hot guess is judged, given the category: the best-ranked entry it names exactly, else the
 * best-ranked one it's a small typo of, else null. Deep editions ask the server; older ones look locally.
 */
export type HotResolve = (cat: string, input: string) => HotMatch | null;
/** Judges a guess against a list the app has (older editions). */
export function localMatch(list: HotEntry[], input: string): HotMatch | null {
  const ex = exactHot(list, input);
  if (ex) return { n: ex.n, v: ex.v, rank: ex.rank, exact: true };
  const t = typoOf(list, input);
  return t ? { n: t.it.n, v: t.it.v, rank: t.it.rank, exact: false, k: t.k } : null;
}

/**
 * Deep editions: the server keeps each category's match keys in buckets by their first two characters, so a
 * guess reads one small bucket. Typos are forgiven within the bucket only (the first two letters must be right).
 */
export const keyBucket = (q: string) => q.slice(0, 2);
/**
 * A category's answers that can actually be given: one whose every name is also a better-ranked answer's name (a
 * car's generations, "Toyota Corolla (E210)", all read as "Toyota Corolla") could never be typed, so it holds no rank.
 */
export function reachableHot(cat: string, items: HotItem[]): HotItem[] {
  const seen = new Set<string>();
  const keep = new Set<HotItem>();
  const byItem = new Map(items.map((it) => [it.n + '\u0000' + it.v, it]));
  for (const e of prepHot({ [cat]: items })[cat]) {
    const fresh = e.keys.filter((k) => !seen.has(k));
    for (const k of e.keys) seen.add(k);
    const it = byItem.get(e.n + '\u0000' + e.v);
    if (fresh.length && it) keep.add(it);
  }
  return items.filter((it) => keep.has(it));
}
/** Buckets a ranked category's keys. A key two entries share goes to the better-ranked one. */
export function hotKeyBuckets(list: HotEntry[]): Record<string, HotKey[]> {
  const seen = new Set<string>(), out: Record<string, HotKey[]> = {};
  for (const it of list)
    for (const k of it.keys) {
      if (seen.has(k)) continue;
      seen.add(k);
      (out[keyBucket(k)] ??= []).push([k, it.rank, it.n, it.v]);
    }
  for (const b of Object.values(out)) b.sort((x, y) => x[1] - y[1]);
  return out;
}
/** Judges a normalized guess against its bucket (sorted by rank). */
export function matchKeys(bucket: HotKey[], q: string): HotMatch | null {
  for (const [k, rank, n, v] of bucket) if (k === q) return { n, v, rank, exact: true };
  if (q.length >= 5) for (const [k, rank, n, v] of bucket) if (near(q, k)) return { n, v, rank, exact: false, k };
  return null;
}
/** A resolver from the server's stored matches for a run's answers (in order). */
export function resolverFromHits(edition: Edition, answers: string[], hits: (HotMatch | null)[]): HotResolve {
  const { order } = hotStart(edition), m = new Map<string, HotMatch | null>();
  answers.forEach((a, i) => m.set(`${order[i % order.length]}\u0000${a}`, hits[i] ?? null));
  return (cat, input) => m.get(`${cat}\u0000${input}`) ?? null;
}

/* ---------------------------------------------------------------- Pulse */
export function pulseStart(edition: Edition) {
  const deck = makeRng(edition.date + 'pulse').shuffle(edition.pulse.slice());
  const a = deck.pop()!, b = deck.pop()!;
  return { deck, a, b };
}
export const pulseCorrect = (a: PulseItem, b: PulseItem, up: boolean) => b.v === a.v || (up ? b.v > a.v : b.v < a.v);

/* ---------------------------------------------------------------- share wording */
export const pulseQuestion = (a: PulseItem, b: PulseItem) => `${a.n} (${short(a.v)}) vs ${b.n}`;
/** The raw answer a timed section records when the clock runs out. */
export const TIMEOUT = '';

/* ---------------------------------------------------------------- replay */
export class InvalidRun extends Error {}

/**
 * Replays a run from its raw answers, one per question, and scores it. Every question counts:
 * a right answer scores its value and adds its streak bonus to the total; a miss scores 0 and resets the streak. A run with every question answered is 'clear' when all
 * were right and 'miss' otherwise; fewer answers means the player left early ('quit').
 */
export function replay(edition: Edition, mode: Mode, answers: string[], resolve?: HotResolve): RunLog {
  if (!MODE_IDS.includes(mode)) throw new InvalidRun('no such game');
  const cap = capFor(edition, mode);
  if (answers.length > cap) throw new InvalidRun('more answers than questions');
  const entries: RunEntry[] = [];
  let run = 0, best = 0;
  /** `value` is what the question was worth (What's Hot: given; Pulse: left out, the streak sets it). */
  const push = (e: Omit<RunEntry, 'pts' | 'run' | 'value' | 'bonus' | 'why'>, value?: number, why = '') => {
    run = e.ok ? run + 1 : 0;
    best = Math.max(best, run);
    const v = value ?? (e.ok ? ladderValue(run) : 0);
    entries.push({ ...e, value: v, why: value == null && e.ok ? `${run} in a row` : why, pts: e.ok ? v : 0, run });
  };

  if (mode === 'hot') {
    const { hot, order, sizes } = hotStart(edition);
    if (!order.length) throw new InvalidRun('no categories today');
    if (edition.deep && !resolve) throw new InvalidRun('needs the server lists');
    const find: HotResolve = resolve ?? ((cat, input) => localMatch(hot[cat], input));
    // The same answer can be used again in another question (it counts each time).
    answers.forEach((input, i) => {
      const cat = order[i % order.length], list = hot[cat], q = HOT_QUESTIONS[cat], size = sizes[cat];
      if (input === TIMEOUT) return push({ q, a: 'Time ran out', ok: false, opts: hotOptions(edition, list, { size }) }, 0, '');
      const it = find(cat, input);
      if (it) {
        push({ q, a: it.n, ok: true, opts: hotOptions(edition, list, { picked: it.n, size, mine: it }) }, hotValue(it.rank, size), `#${it.rank} in the category`);
      } else {
        push({ q, a: input, ok: false, note: 'Not on the list', opts: hotOptions(edition, list, { size }) }, 0, '');
      }
    });
  }

  if (mode === 'pulse') {
    const start = pulseStart(edition), deck = start.deck;
    let { a, b } = start;
    answers.forEach((g, i) => {
      if (g !== 'up' && g !== 'down') throw new InvalidRun('bad guess');
      const up = g === 'up';
      push({
        q: pulseQuestion(a, b), a: `${up ? 'Higher' : 'Lower'} (${short(b.v)})`, ok: pulseCorrect(a, b, up),
        note: `${b.n} had ${short(b.v)} views vs ${short(a.v)}`,
        opts: [
          { n: '▲ Higher', right: pulseCorrect(a, b, true), picked: up },
          { n: '▼ Lower', right: pulseCorrect(a, b, false), picked: !up },
        ],
      });
      if (i < answers.length - 1) { a = b; b = deck.pop()!; }
    });
  }

  const right = entries.filter((e) => e.ok).length;
  const end: RunEnd = entries.length < cap ? 'quit' : right === cap ? 'clear' : 'miss';
  const points = entries.reduce((sum, e) => sum + e.pts, 0);
  // Streaks only exist in Pulse, so only Pulse runs report one (it feeds the leaderboard's streak column).
  return { mode, streak: hasStreak(mode) ? best : 0, right, points, end, entries };
}
