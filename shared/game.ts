// The game rules, shared by the app (to play) and the Worker (to replay and score submitted runs).
// Everything here must be deterministic: same edition + same answers = same streak and points.
import type { Edition, HotItem, Mode, PulseItem, RunEnd, RunEntry, RunLog, SpikeItem } from './types';
import { dayLabel, lev, norm, short } from './format';
import { makeRng, type Rng } from './rng';

/* ---------------------------------------------------------------- scoring
 * Each right answer is worth 10–50 points depending on how hard it was. Difficulty comes
 * straight from the edition's own data, so scores are free, instant, and identical for everyone.
 *   What's Hot  obscurity: where the answer's views sit between the category's most- and
 *               least-read entries, on a log scale. Naming the #1 film = 10, a deep cut = 50.
 *   Pulse       closeness: the ratio of the two view counts. 10x apart = ~14, near-tie = ~50.
 *   Spike       decoys: how close the nearest wrong option's peak is to the real one.
 *               2 days apart = 50, 8+ days apart = 10.
 */
export const MIN_POINTS = 10, MAX_POINTS = 50;
const scale = (t: number) => MIN_POINTS + Math.round((MAX_POINTS - MIN_POINTS) * Math.min(1, Math.max(0, t)));

export function hotPoints(list: HotEntry[], it: HotEntry) {
  const top = list[0].v, low = list[list.length - 1].v;
  if (top <= low) return MIN_POINTS;
  return scale((Math.log(top) - Math.log(it.v)) / (Math.log(top) - Math.log(low)));
}

export const pulsePoints = (a: PulseItem, b: PulseItem) =>
  scale(Math.min(a.v, b.v) / Math.max(a.v, b.v, 1));

export function spikePoints(r: SpikeRound) {
  const nearest = Math.min(...r.opts.filter((o) => o !== r.s).map((o) => Math.abs(o.pk - r.s.pk)));
  return scale((8 - nearest) / 6);
}

/** Point tiers, each a step up the news ladder. Used in shares, in-game chips and the leaderboard legend. */
export const TIERS = [
  { min: 42, icon: '🚨', name: 'Breaking' },
  { min: 34, icon: '📡', name: 'Exclusive' },
  { min: 26, icon: '📺', name: 'Headline' },
  { min: 18, icon: '📻', name: 'Bulletin' },
  { min: MIN_POINTS, icon: '📰', name: 'Brief' },
] as const;
export type Tier = (typeof TIERS)[number];
export const tierFor = (pts: number): Tier => TIERS.find((t) => pts >= t.min) ?? TIERS[TIERS.length - 1];
/** "10–17" style range for a tier, for legends. */
export const tierRange = (t: Tier) => {
  const i = TIERS.indexOf(t);
  return `${t.min}–${i === 0 ? MAX_POINTS : TIERS[i - 1].min - 1}`;
};

/* ---------------------------------------------------------------- What's Hot */
export const HOT_SECONDS = 25;
export const HOT_QUESTIONS: Record<string, string> = {
  film: 'Name a movie people are reading about',
  actor: 'Name an actor or actress in the news',
  tv: 'Name a TV show people are reading about',
  music: 'Name a musician or band in the news',
  sport: 'Name an athlete or coach in the news',
  tech: 'Name a company, app or game in the news',
  pol: 'Name a politician in the news',
  biz: 'Name a business leader or creator in the news',
};

export interface HotEntry extends HotItem { rank: number; keys: string[] }
export type HotLists = Record<string, HotEntry[]>;
const PEOPLE = new Set(['actor', 'music', 'sport', 'pol', 'biz']);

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

/** The day's category order. Round i asks order[i % order.length]. */
export function hotStart(edition: Edition) {
  const hot = prepHot(edition.hot);
  const order = makeRng(edition.date + 'hot').shuffle(Object.keys(hot).filter((k) => HOT_QUESTIONS[k] && hot[k].length >= 6));
  return { hot, order };
}

/** Exact key match first, then a small typo allowance on longer answers. */
export function matchHot(list: HotEntry[], input: string): HotEntry | null {
  const q = norm(input);
  if (!q) return null;
  for (const it of list) if (it.keys.includes(q)) return it;
  if (q.length >= 5)
    for (const it of list)
      for (const k of it.keys) if (k.length >= 5 && lev(q, k) <= (k.length >= 9 ? 2 : 1)) return it;
  return null;
}

/* ---------------------------------------------------------------- Pulse */
export function pulseStart(edition: Edition) {
  const deck = makeRng(edition.date + 'pulse').shuffle(edition.pulse.slice());
  const a = deck.pop()!, b = deck.pop()!;
  return { deck, a, b };
}
export const pulseCorrect = (a: PulseItem, b: PulseItem, up: boolean) => b.v === a.v || (up ? b.v > a.v : b.v < a.v);

/* ---------------------------------------------------------------- Spike Detective */
export type Spike = SpikeItem & { pk: number };
export interface SpikeRound { s: Spike; opts: Spike[] }
export const hasSpikes = (spike: SpikeItem[] | undefined) => !!spike && spike.length >= 2;

export function spikeStart(edition: Edition) {
  const rng = makeRng(edition.date + 'spike');
  const all: Spike[] = edition.spike.map((x) => ({ ...x, pk: x.d.indexOf(Math.max(...x.d)) }));
  const deck = rng.shuffle(all.slice());
  return { rng, all, deck, first: spikeDeal(all, deck, rng) };
}

/** Next mystery spike plus three decoys whose peaks fall on clearly different days. */
export function spikeDeal(all: Spike[], deck: Spike[], rng: Rng): SpikeRound {
  const s = deck.pop()!;
  const pool = rng.shuffle(all.filter((x) => x.s !== s.s && Math.abs(x.pk - s.pk) > 1)).slice(0, 3);
  return { s, opts: rng.shuffle([s, ...pool]) };
}

/* ---------------------------------------------------------------- share wording */
export const pulseQuestion = (a: PulseItem, b: PulseItem) => `${a.n} (${short(a.v)}) vs ${b.n}`;
export const spikeQuestion = (edition: Edition, s: Spike) => `Peak of ${short(Math.max(...s.d))} on ${dayLabel(edition.spikeStart, s.pk)}`;

/* ---------------------------------------------------------------- replay */
export class InvalidRun extends Error {}

/**
 * Replays a run from its raw answers. The streak is the right answers before the first miss;
 * anything submitted after a miss, or after the deck runs out, makes the run invalid.
 * `claimed` only matters for How it ended when nothing was missed (timeout vs. quitting).
 */
export function replay(edition: Edition, mode: Mode, answers: string[], claimed: RunEnd): RunLog {
  const entries: RunEntry[] = [];
  let end: RunEnd = claimed === 'timeout' && mode === 'hot' ? 'timeout' : 'quit';
  const stop = (i: number, how: RunEnd) => {
    if (i !== answers.length - 1) throw new InvalidRun('answers after the run ended');
    end = how;
  };

  if (mode === 'hot') {
    const { hot, order } = hotStart(edition);
    if (!order.length) throw new InvalidRun('no categories today');
    const used = new Set<string>();
    answers.forEach((input, i) => {
      const cat = order[i % order.length], list = hot[cat], it = matchHot(list, input);
      if (it && !used.has(it.n)) {
        used.add(it.n);
        entries.push({ q: HOT_QUESTIONS[cat], a: it.n, ok: true, pts: hotPoints(list, it) });
      } else {
        entries.push({ q: HOT_QUESTIONS[cat], a: input, ok: false, pts: 0 });
        stop(i, 'miss');
      }
    });
    if (end === 'timeout') entries.push({ q: HOT_QUESTIONS[order[answers.length % order.length]], a: 'Time ran out', ok: false, pts: 0 });
  }

  if (mode === 'pulse') {
    const start = pulseStart(edition), deck = start.deck;
    let { a, b } = start;
    answers.forEach((g, i) => {
      if (g !== 'up' && g !== 'down') throw new InvalidRun('bad guess');
      const up = g === 'up', ok = pulseCorrect(a, b, up);
      entries.push({ q: pulseQuestion(a, b), a: `${up ? 'Higher' : 'Lower'} (${short(b.v)})`, ok, pts: ok ? pulsePoints(a, b) : 0 });
      if (!ok) return stop(i, 'miss');
      if (!deck.length) return stop(i, 'clear');
      a = b; b = deck.pop()!;
    });
  }

  if (mode === 'spike') {
    if (!hasSpikes(edition.spike)) throw new InvalidRun('no spikes today');
    const { rng, all, deck, first } = spikeStart(edition);
    let round = first;
    answers.forEach((slug, i) => {
      const picked = round.opts.find((o) => o.s === slug);
      if (!picked) throw new InvalidRun('pick was not an option');
      const ok = picked === round.s;
      entries.push({ q: spikeQuestion(edition, round.s), a: picked.n, ok, pts: ok ? spikePoints(round) : 0 });
      if (!ok) return stop(i, 'miss');
      if (!deck.length) return stop(i, 'clear');
      round = spikeDeal(all, deck, rng);
    });
  }

  const right = entries.filter((e) => e.ok);
  return { mode, streak: right.length, points: right.reduce((s, e) => s + e.pts, 0), end, entries };
}
