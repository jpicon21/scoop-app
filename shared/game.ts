// The game rules, shared by the app (to play) and the Worker (to replay and score submitted runs).
// Everything here must be deterministic: same edition + same answers = same score.
import type { Edition, HotItem, HotKey, HotMatch, Mode, PulseItem, RunEnd, RunEntry, RunLog, RunOption, SpikeItem } from './types';
import { dayLabel, lev, norm, short } from './format';
import { makeRng } from './rng';
import { CATEGORIES } from './categories';

/* ---------------------------------------------------------------- scoring
 * Every right answer is worth one of 5 / 10 / 25 / 35 / 50 / 75 (75 is The Scoop). What sets it depends on the section:
 *   What's Hot  share of the category: #1 in the category is The Scoop (75); the rest score by how far
 *               up the category's list they are as a percentage (top 0.1% = 50, 1% = 35, 20% = 25,
 *               anywhere else on the list = 10), so tiers stay in proportion however long the list is.
 *   Spike       closeness: you type the story you think made the spike; it scores by how near your
 *               answer ranks to the real story on the same list. The exact story = 75, within 3 ranks = 50,
 *               within 10 = 35, within 25 = 25, within 100 = 10; further off counts as a miss.
 *               Wide on purpose: it's a hard section, so naming anything near the story should still score. Spikes come
 *               from the day's own top stories, so both ranks are real.
 *   Pulse       the streak itself: each right guess is worth its place in the current run of right
 *               guesses (ladderValue): 5, 5, 10, 25, 35, 35, 35, 50, 50, and the 10th in a row is The
 *               Scoop (75). 10 questions; 10 for 10 is 325.
 * What's Hot and Spike have no streaks: each answer stands alone. A wrong answer scores 0 and the run
 * goes on until every question is answered. A section has no bonus; every question right in all three on the same
 * day adds PERFECT_BONUS to the edition.
 */
/**
 * Value tiers. `hot` is the share of a What's Hot category (from the top) that earns `min` (0: only #1);
 * `spike` the most ranks a Spike answer can be off (-1: only the exact story, null: not in Spike);
 * `run` how many right in a row a Pulse guess needs (null: not in Pulse). The Scoop is #1 in a What's Hot category,
 * the exact story in Spike and the 10th right in a row in Pulse.
 */
export const TIERS = [
  { min: 75, icon: '🔥', name: 'The Scoop', hot: 0, spike: -1, run: 10 },
  { min: 50, icon: '🚨', name: 'Breaking', hot: 0.001, spike: 3, run: 8 },
  { min: 35, icon: '📡', name: 'Exclusive', hot: 0.01, spike: 10, run: 5 },
  { min: 25, icon: '📺', name: 'Headline', hot: 0.2, spike: 25, run: 4 },
  { min: 10, icon: '📻', name: 'Bulletin', hot: 1, spike: 100, run: 3 },
  // Pulse only: What's Hot and Spike start at 10, so any right answer there is worth at least that.
  { min: 5, icon: '📰', name: 'Brief', hot: null, spike: null, run: 1 },
] as const;
export type Tier = (typeof TIERS)[number];
/** The top tier, in every section: #1 in the category, the exact story, the 10th right in a row. */
export const SCOOP = TIERS[0];
/** The tiers a section can award, best first. */
export const tiersFor = (m: Mode): readonly Tier[] => TIERS.filter((t) => (m === 'hot' ? t.hot : m === 'spike' ? t.spike : t.run) != null);
/** Spike: naming the exact story. */
export const SPIKE_EXACT = TIERS.find((t) => t.spike === -1)!.min;
/** Most a single question in a section is worth: 75 (The Scoop) in each. */
export const maxPoints = (m: Mode) => tiersFor(m)[0].min;
/** The tier for a question's value (not counting What's Hot's streak bonus). */
export const tierFor = (value: number): Tier => TIERS.find((t) => value >= t.min) ?? TIERS[TIERS.length - 1];
/** Pulse: what the `inRow`-th right guess in a row is worth. 5, 5, 10, 25, 35, 35, 35, 50, 50, then 75 for the 10th. */
export const ladderValue = (inRow: number) => (TIERS.find((t) => t.run != null && inRow >= t.run) ?? TIERS[TIERS.length - 1]).min;

/** What earns a tier in each section, for the legend: "#1 in the category", "8th+ in a row", ... */
export function tierRule(m: Mode, t: Tier): string {
  const i = TIERS.indexOf(t), prev = i ? TIERS[i - 1] : null;
  if (m === 'hot') return t.hot == null ? '' : t.hot === 0 ? 'The Scoop: #1 in the category' : t.hot >= 1 ? 'Anywhere else on the list' : `Top ${+(t.hot * 100).toFixed(1)}% of the category`;
  if (m === 'spike') return t.spike == null ? '' : t.spike < 0 ? 'the exact story' : `within ${t.spike} ranks`;
  if (t.run == null) return '';
  if (!prev || prev.run == null) return `${ordinal(t.run)}${t.run >= CAPS.pulse ? '' : '+'} in a row`;
  const to = prev.run - 1;
  return to === t.run ? `${ordinal(t.run)} in a row` : `${ordinal(t.run)}–${ordinal(to)} in a row`;
}
const ordinal = (n: number) => `${n}${n % 100 >= 11 && n % 100 <= 13 ? 'th' : ['th', 'st', 'nd', 'rd'][n % 10] ?? 'th'}`;

/** Only Pulse has streaks (its values climb with them); What's Hot and Spike score each answer alone. */
export const hasStreak = (m: Mode) => m === 'pulse';

/** The day's most-read list: every topic in the edition, views high to low. */
const lists = new WeakMap<Edition, number[]>();
export function dayList(edition: Edition): number[] {
  let l = lists.get(edition);
  if (!l) {
    const seen = new Map<string, number>();
    for (const items of Object.values(edition.hot)) for (const x of items) seen.set(x.n, Math.max(seen.get(x.n) ?? 0, x.v));
    for (const x of edition.pulse) seen.set(x.n, Math.max(seen.get(x.n) ?? 0, x.v));
    for (const x of edition.spike) if (!seen.has(x.n)) seen.set(x.n, spikeViews(x));
    l = [...seen.values()].sort((a, b) => b - a);
    lists.set(edition, l);
  }
  return l;
}
/** Where a view count would rank on the day's list (1 = most read). */
export const rankOn = (edition: Edition, views: number) => 1 + dayList(edition).filter((v) => v > views).length;
/**
 * What's Hot: the lowest rank in a category of `size` entries that still earns each tier. #1 alone is The
 * Scoop; each tier after reaches at least one rank further than the last, so short lists still have every tier.
 */
export function hotCuts(size: number): number[] {
  const cuts: number[] = [];
  for (const t of tiersFor('hot')) {
    const prev = cuts[cuts.length - 1] ?? 0, share = t.hot ?? 1;
    cuts.push(share === 0 ? 1 : share >= 1 ? Infinity : Math.max(prev + 1, Math.ceil(size * share)));
  }
  return cuts;
}
/** What's Hot: value of naming the story ranked `rank` in a category of `size` entries (#1 = The Scoop, 75; never under 10). */
export const hotValue = (rank: number, size: number) => {
  const cuts = hotCuts(size);
  return tiersFor('hot')[cuts.findIndex((c) => rank <= c)].min;
};

/** Questions per section. A perfect edition is 8 + 10 + 6 = 24. */
export const CAPS: Record<Mode, number> = { hot: 8, pulse: 10, spike: 6 };
export const EDITION_CAP = CAPS.hot + CAPS.pulse + CAPS.spike;
/** A section's question count on a given day: smaller when the edition has fewer questions (e.g. a quiet day for spikes). */
export const capFor = (edition: Edition, m: Mode) =>
  m === 'hot' ? CAPS.hot : m === 'pulse' ? Math.min(CAPS.pulse, edition.pulse.length - 1) : Math.min(CAPS.spike, edition.spike.length);
/** Best possible What's Hot run: The Scoop every time. 8 x 75 = 600. */
export const HOT_MAX = CAPS.hot * maxPoints('hot');
/** Best Pulse run: n right in a row on the ladder. 10 for 10 = 325. */
export const ladderMax = (n: number) => Array.from({ length: n }, (_, i) => ladderValue(i + 1)).reduce((a, b) => a + b, 0);
/** "Front Page" bonus for a perfect edition: every question right in all three sections on the same day. */
export const PERFECT_BONUS = 150;
/** Bonus for one day, given how each section's run ended (null = not played). */
export const editionBonus = (ends: Partial<Record<Mode, RunEnd | null | undefined>>) =>
  (['hot', 'pulse', 'spike'] as const).every((m) => ends[m] === 'clear') ? PERFECT_BONUS : 0;

/**
 * A best-case day, used to size the newsroom titles: What's Hot with the top answer in each category
 * (HOT_MAX = 600 is the ceiling), every spike named exactly (6 x 75 = 450),
 * 10 for 10 in Pulse (325), plus the Front Page bonus. A fixed yardstick, not an exact max: values depend on the day's topics.
 */
export const EDITION_PAR = 1250;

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
/** The most a section can score that day, a perfect score: 600, 450 and 325 on a full day. */
export const sectionMax = (edition: Edition, m: Mode) => bestOf(m, capFor(edition, m));
/**
 * Every answer right, each at the section's lowest value (What's Hot and Spike 10, Pulse 5): What's Hot 8 x 10 = 80,
 * Spike 6 x 10 = 60, Pulse 10 x 5 = 50 on a full day. The most an Intern scores.
 */
export const sectionFloor = (m: Mode, cap: number) => cap * tiersFor(m)[tiersFor(m).length - 1].min;

/**
 * The levels for one section's points on a day (`edition`; a full day's without it), highest first: a newsroom
 * character and their job (`note`, set in italics). 🕷️ J. Jonah Jameson (Editor-in-Chief) takes the top 101 points up
 * to a perfect score (`TOP_RANGE`, fewer on a short day). 📸 Jimmy Olsen (Intern) runs up to 9 past every answer right
 * at the section's lowest value (`sectionFloor` + `INTERN_PAST`). Between them, 👠 Carrie Bradshaw (Columnist) starts
 * where Intern ends, and 🐢 April O'Neil (Reporter) and 📺 Ron Burgundy (Anchor) at 15% and 36% of the way from the
 * floor to perfect (`LEVEL_SHARES`), rounded to 5, so an average answer (31) is the top end of Reporter. On a full day:
 *   What's Hot  Intern 0–89, Columnist 90–159, Reporter 160–264, Anchor 265–498, Editor-in-Chief 499–600
 *   Spike       Intern 0–69, Columnist 70–119, Reporter 120–199, Anchor 200–348, Editor-in-Chief 349–450
 *   Pulse       Intern 0–59, Columnist 60–89,  Reporter 90–149,  Anchor 150–223, Editor-in-Chief 224–325
 */
export const LEVEL_SHARES = { reporter: 0.15, anchor: 0.36 } as const;
/** Points below a perfect score that still make Editor-in-Chief on a full day (scaled by the day's questions). */
export const TOP_RANGE = 101;
/** Intern runs this far past the floor: What's Hot 0–89, Spike 0–69, Pulse 0–59 on a full day. */
export const INTERN_PAST = 9;
export const deskLadder = (m: Mode, edition?: Edition): Ladder => {
  const cap = edition ? capFor(edition, m) : CAPS[m];
  const best = bestOf(m, cap), floor = sectionFloor(m, cap);
  const at = (f: number) => Math.round((floor + (best - floor) * f) / 5) * 5, columnist = floor + INTERN_PAST + 1;
  const ladder: Rank[] = [
    { max: best, min: Math.min(best, Math.max(columnist, best - Math.round((TOP_RANGE * cap) / CAPS[m]))), name: 'J. Jonah Jameson', note: 'Editor-in-Chief', icon: '🕷️' },
    { min: at(LEVEL_SHARES.anchor), name: 'Ron Burgundy', note: 'Anchor', icon: '📺' },
    { min: at(LEVEL_SHARES.reporter), name: "April O'Neil", note: 'Reporter', icon: '🐢' },
    { min: columnist, name: 'Carrie Bradshaw', note: 'Columnist', icon: '👠' },
    { min: 0, name: 'Jimmy Olsen', note: 'Intern', icon: '📸' },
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

/* ---------------------------------------------------------------- Spike Watch */
export const SPIKE_SECONDS = 30;
export type Spike = SpikeItem & { pk: number };
export const hasSpikes = (spike: SpikeItem[] | undefined) => !!spike && spike.length >= 1;
/** A spike story's views on the edition's day. */
export const spikeViews = (x: SpikeItem) => x.v ?? x.d[x.d.length - 1] ?? 0;

/** The day's spikes in play order (question i is order[i]). */
export function spikeStart(edition: Edition): Spike[] {
  const all: Spike[] = edition.spike.map((x) => ({ ...x, pk: x.d.indexOf(Math.max(...x.d)) }));
  return makeRng(edition.date + 'spike').shuffle(all);
}

/** A story on the day's list a player can name: What's Hot entries (with aliases), Pulse topics and spikes. */
export interface Topic { n: string; v: number; keys: string[] }
const topicsCache = new WeakMap<Edition, Topic[]>();
export function dayTopics(edition: Edition): Topic[] {
  let out = topicsCache.get(edition);
  if (!out) {
    const by = new Map<string, Topic>();
    for (const list of Object.values(prepHot(edition.hot))) for (const it of list) if (!by.has(it.n)) by.set(it.n, { n: it.n, v: it.v, keys: it.keys });
    const plain = (n: string, s: string) => [...new Set([n, s.replace(/_/g, ' '), s.replace(/_/g, ' ').replace(/\s*\(.*?\)\s*/g, '')].map(norm).filter(Boolean))];
    for (const x of edition.pulse) if (!by.has(x.n)) by.set(x.n, { n: x.n, v: x.v, keys: plain(x.n, x.s) });
    for (const x of edition.spike) if (!by.has(x.n)) by.set(x.n, { n: x.n, v: spikeViews(x), keys: plain(x.n, x.s) });
    out = [...by.values()].sort((a, b) => b.v - a.v);
    topicsCache.set(edition, out);
  }
  return out;
}

/** How many of the day's other stories Spike shows under the chart. */
export const SPIKE_CLUES = 3;
/** Other stories from the day, shown as clues under a spike. `topic` is their shared category, if they have one. */
export interface SpikeClues { topic: string | null; list: { n: string; v: number }[] }
const cluesCache = new WeakMap<Edition, Map<string, SpikeClues>>();
/**
 * The clues under a spike: the day's most-read stories in its category (its Pulse topic, plus its What's Hot list),
 * or the day's top stories when that finds too few. Never a spike story (each one answers some question), nor
 * one whose name contains a spike's or is contained in one; naming a clue scores nothing (spikeScore).
 */
export function spikeClues(edition: Edition, s: SpikeItem): SpikeClues {
  let cache = cluesCache.get(edition);
  if (!cache) cluesCache.set(edition, (cache = new Map()));
  const hit = cache.get(s.n);
  if (hit) return hit;

  const topics = dayTopics(edition), byName = new Map(topics.map((t) => [t.n, t]));
  const spikeKeys = new Set(edition.spike.flatMap((x) => byName.get(x.n)?.keys ?? [norm(x.n)]));
  const spikeNames = edition.spike.map((x) => norm(x.n)).filter((k) => k.length >= 5);
  const allowed = (t: Topic) => !t.keys.some((k) => spikeKeys.has(k)) &&
    !spikeNames.some((k) => { const m = norm(t.n); return m.length >= 5 && (m.includes(k) || k.includes(m)); });

  // Most-read first; one article can be listed under two names, so a repeat view count is skipped.
  const pick = (names?: Set<string>) => {
    const out: { n: string; v: number }[] = [];
    for (const t of topics) if ((!names || names.has(t.n)) && allowed(t) && !out.some((o) => o.v === t.v) && out.push({ n: t.n, v: t.v }) >= SPIKE_CLUES) break;
    return out;
  };
  // Its What's Hot category if it has one, else its Pulse topic, else the day's top stories.
  const cat = spikeCat(edition, s);
  const topic = edition.pulse.find((x) => x.n === s.n)?.t;
  const groups: [string, string[]][] = [];
  if (cat) groups.push([HOT_NOUNS[cat][0].toUpperCase() + HOT_NOUNS[cat].slice(1), edition.hot[cat].map((x) => x.n)]);
  if (topic) groups.push([topic, edition.pulse.filter((x) => x.t === topic).map((x) => x.n)]);
  let out: SpikeClues = { topic: null, list: pick() };
  for (const [label, names] of groups) {
    const list = pick(new Set(names));
    if (list.length >= 3) { out = { topic: label, list }; break; }
  }
  cache.set(s.n, out);
  return out;
}

/** A spike story's What's Hot category on the day's list, if it's in one. */
const spikeCat = (edition: Edition, s: SpikeItem) => Object.keys(edition.hot).find((c) => HOT_NOUNS[c] && edition.hot[c].some((x) => x.n === s.n));

/**
 * What kind of story a spike can be, for its question: "What athlete caused this spike?" ('person': "Who caused
 * this spike?"). The nightly job's Claude pass picks one per spike (SpikeItem.k).
 */
export const SPIKE_KINDS = [
  'person', 'athlete', 'sports team', 'sports event', 'actor', 'musician', 'band', 'song', 'album', 'movie', 'TV show',
  'video game', 'book', 'author', 'company', 'product', 'website', 'political figure', 'royal', 'business figure',
  'online creator', 'event', 'holiday', 'place', 'fictional character', 'topic',
  'comedian', 'director', 'TV host', 'rapper', 'soccer player', 'football player', 'basketball player', 'fighter',
  'anime', 'car', 'animal', 'country', 'city',
] as const;
/** Without Claude's kind: the spike's What's Hot category, worded like that section's question. */
const KIND_OF_CAT: Record<string, string> = Object.fromEntries(Object.entries(CATEGORIES).map(([k, c]) => [k, c.kind]));
/** A spike's question: what kind of story caused it, when that's known. */
export function spikeHeadline(edition: Edition, s: SpikeItem): string {
  const cat = spikeCat(edition, s);
  const kind = s.k && (SPIKE_KINDS as readonly string[]).includes(s.k) ? s.k : cat && KIND_OF_CAT[cat];
  if (!kind) return 'Whose spike is this?';
  return kind === 'person' ? 'Who caused this spike?' : `What ${kind} caused this spike?`;
}

/** Spike hints: up to HINT_MAX per spike, each taking HINT_COST points off the score so far (never below 0). */
export const HINT_MAX = 2;
export const HINT_COST = 2;
const STOP = new Set(['the', 'and', 'for', 'with', 'from', 'its', 'his', 'her', 'who', 'was', 'are', 'one', 'new']);
const wordsOf = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\(.*?\)/g, ' ').split(/[^a-z0-9]+/).filter((w) => w.length >= 3 && !STOP.has(w));
/** True when a hint gives the answer away: a word of the name is in it (or a word starting with one, like "Swifties"). */
export function hintLeaks(name: string, hint: string): boolean {
  const ws = wordsOf(name), n = norm(name);
  return (n.length >= 4 && norm(hint).includes(n)) || wordsOf(hint).some((h) => ws.some((w) => h === w || (w.length >= 4 && h.startsWith(w))));
}
const nameWords = (n: string) => n.replace(/\s*\(.*?\)\s*/g, ' ').split(/\s+/).map((w) => w.replace(/[^\p{L}\p{N}]/gu, '')).filter(Boolean);
/** The fallback hints, from the name alone: its shape, then how its words start. */
function nameHints(n: string): [string, string] {
  const ws = nameWords(n), ls = ws.map((w) => w.length);
  if (ws.length <= 1) return [`One word, ${ls[0] ?? 0} letters.`, `It starts with “${(ws[0] ?? '').slice(0, 2).toUpperCase()}”.`];
  return [`${ws.length} words: ${ls.slice(0, -1).join(', ')} and ${ls[ls.length - 1]} letters.`, `Its words start with ${ws.map((w) => w[0].toUpperCase()).join(', ')}.`];
}
/**
 * A spike's two hints, in the order they're given: Claude's (a nudge, then a sharper pointer), or, for any that's
 * missing or gives the name away, one from the name itself (its shape, then its initials).
 */
export function spikeHints(s: SpikeItem): string[] {
  return nameHints(s.n).map((f, i) => {
    const h = s.h?.[i]?.trim();
    return h && h.length <= 160 && !hintLeaks(s.n, h) ? h : f;
  });
}

/**
 * Spike scoring: how near the named story ranks to the real one. 0 = too far off (a miss), or `clue`: it's one
 * of the clues shown under the chart, which never score.
 */
export function spikeScore(edition: Edition, s: Spike, named: Topic): { value: number; real: number; yours: number; clue: boolean } {
  const real = rankOn(edition, spikeViews(s)), yours = rankOn(edition, named.v);
  if (named.n === s.n) return { value: SPIKE_EXACT, real, yours, clue: false };
  if (spikeClues(edition, s).list.some((c) => c.n === named.n)) return { value: 0, real, yours, clue: true };
  return { value: spikeOffValue(Math.abs(yours - real)), real, yours, clue: false };
}

/** Spike: what an answer `off` ranks from the real story is worth (0 past the last tier). */
const spikeOffValue = (off: number) => TIERS.find((x) => x.spike != null && x.spike >= 0 && off <= x.spike)?.min ?? 0;
/** Spike: the most ranks an answer can be off and still score (100). */
export const SPIKE_REACH = Math.max(...TIERS.map((t) => t.spike ?? 0));

/**
 * For review: every story a spike's answer could have been, the day's list from SPIKE_REACH ranks above the real
 * story to SPIKE_REACH below (the ones that score), most read first, each with its rank and what naming it was worth.
 * Clues are on it at 0. `picked` is yours. `keys` (normalized names and aliases) make it searchable.
 */
export function spikeOptions(edition: Edition, s: SpikeItem, picked?: string): (RunOption & { keys: string[] })[] {
  const real = rankOn(edition, spikeViews(s));
  const clues = new Set(spikeClues(edition, s).list.map((c) => c.n));
  const out: (RunOption & { keys: string[] })[] = [];
  for (const t of dayTopics(edition)) {
    const rank = rankOn(edition, t.v), off = Math.abs(rank - real);
    if (t.n !== s.n && off > SPIKE_REACH) continue;
    const pts = t.n === s.n ? SPIKE_EXACT : clues.has(t.n) ? 0 : spikeOffValue(off);
    out.push({ n: t.n, note: clues.has(t.n) ? `clue · #${rank}` : `#${rank}`, pts, right: pts > 0, picked: t.n === picked, keys: t.keys });
  }
  return out;
}

/* ---------------------------------------------------------------- share wording */
export const pulseQuestion = (a: PulseItem, b: PulseItem) => `${a.n} (${short(a.v)}) vs ${b.n}`;
export const spikeQuestion = (edition: Edition, s: Spike) => `Peak of ${short(Math.max(...s.d))} on ${dayLabel(edition.spikeStart, s.pk)}`;
/** The raw answer a timed section records when the clock runs out. */
export const TIMEOUT = '';

/* ---------------------------------------------------------------- replay */
export class InvalidRun extends Error {}

/**
 * Replays a run from its raw answers, one per question, and scores it. Every question counts:
 * a right answer scores its value and adds its streak bonus to the total; a miss scores 0 and resets the streak. A run with every question answered is 'clear' when all
 * were right and 'miss' otherwise; fewer answers means the player left early ('quit').
 * `hints` (Spike): hints taken per question; each takes HINT_COST off the score so far, which never goes below 0.
 */
export function replay(edition: Edition, mode: Mode, answers: string[], resolve?: HotResolve, hints?: number[]): RunLog {
  const cap = capFor(edition, mode);
  if (answers.length > cap) throw new InvalidRun('more answers than questions');
  if (hints && (mode !== 'spike' || hints.length > answers.length || !hints.every((h) => Number.isInteger(h) && h >= 0 && h <= HINT_MAX))) {
    throw new InvalidRun('bad hints');
  }
  const entries: RunEntry[] = [];
  let run = 0, best = 0;
  /** `value` is what the question was worth (What's Hot and Spike: given; Pulse: left out, the streak sets it). */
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
    const used = new Set<string>();
    answers.forEach((input, i) => {
      const cat = order[i % order.length], list = hot[cat], q = HOT_QUESTIONS[cat], size = sizes[cat];
      if (input === TIMEOUT) return push({ q, a: 'Time ran out', ok: false, opts: hotOptions(edition, list, { size }) }, 0, '');
      const it = find(cat, input);
      if (it && !used.has(it.n)) {
        used.add(it.n);
        push({ q, a: it.n, ok: true, opts: hotOptions(edition, list, { picked: it.n, size, mine: it }) }, hotValue(it.rank, size), `#${it.rank} in the category`);
      } else {
        push({ q, a: input, ok: false, note: it ? 'Already used' : 'Not on the list', opts: hotOptions(edition, list, { size }) }, 0, '');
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

  if (mode === 'spike') {
    if (!hasSpikes(edition.spike)) throw new InvalidRun('no spikes today');
    const order = spikeStart(edition), used = new Set<string>();
    answers.forEach((input, i) => {
      const s = order[i], q = spikeQuestion(edition, s), real = rankOn(edition, spikeViews(s));
      const truth: RunOption = { n: s.n, note: `#${real} today`, pts: SPIKE_EXACT, right: true };
      const h = hints?.[i] ? { hints: hints[i] } : {};
      if (input === TIMEOUT) return push({ q, a: 'Time ran out', ok: false, opts: [truth], ...h }, 0);
      const named = matchHot(dayTopics(edition), input);
      if (!named || used.has(named.n)) return push({ q, a: input, ok: false, note: named ? 'Already used' : 'Not on the list', opts: [truth], ...h }, 0);
      used.add(named.n);
      const { value, yours, clue } = spikeScore(edition, s, named);
      const exact = named.n === s.n;
      push({
        ...h,
        q, a: named.n, ok: value > 0, note: exact ? undefined : clue ? 'A clue, not the answer' : `${Math.abs(yours - real)} ranks off`,
        opts: exact ? [{ ...truth, picked: true }] : [truth, { n: named.n, note: `#${yours} today`, pts: value || undefined, picked: true, right: value > 0 }],
      }, value, exact ? 'the exact story' : `#${yours} vs #${real} today`);
    });
  }

  const right = entries.filter((e) => e.ok).length;
  const end: RunEnd = entries.length < cap ? 'quit' : right === cap ? 'clear' : 'miss';
  // Hints are paid before their question's answer, and the score never goes below 0: a hint taken at 0 is free.
  // They count only on questions answered (leaving mid-question drops that one, hints and all).
  let points = 0, used = 0, paid = 0;
  for (const e of entries) {
    if (e.hints) {
      e.hintCost = Math.min(points, e.hints * HINT_COST);
      points -= e.hintCost; used += e.hints; paid += e.hintCost;
    }
    points += e.pts;
  }
  // Streaks only exist in Pulse, so only Pulse runs report one (it feeds the leaderboard's streak column).
  return { mode, streak: hasStreak(mode) ? best : 0, right, points, ...(used ? { hints: used, hintCost: paid } : {}), end, entries };
}
