// Scoring and replay (shared/game.ts). The app scores with this while you play and the Worker replays a
// filed run with it, so a change here changes every leaderboard: these pin the rules down.
import { describe, expect, it } from 'vitest';
import sample from '../src/lib/sample-edition.json';
import type { Edition, HotMatch } from '../shared/types';
import {
  CAPS, HOT_MAX, InvalidRun, PERFECT_BONUS, PERFECT_SECTION, TIERS, TIMEOUT, capFor, editionBonus, hotCuts, hotKeyBuckets,
  hotStart, hotValue, ladderMax, ladderValue, localMatch, matchKeys, maxPoints, pulseCorrect, pulseStart, replay,
  rankOn, resolverFromHits, sectionMax, SPIKE_CLUES, spikeClues, spikeStart, spikeViews, tierRule,
} from '../shared/game';
import { norm } from '../shared/format';

const edition = sample as unknown as Edition;

describe('tiers', () => {
  it('What\'s Hot tops out at The Scoop (75); the others at Breaking (50)', () => {
    expect(maxPoints('hot')).toBe(75);
    expect(maxPoints('pulse')).toBe(50);
    expect(maxPoints('spike')).toBe(50);
    expect(HOT_MAX).toBe(8 * 75 + PERFECT_SECTION);
  });

  it('describes each tier for the scoring key', () => {
    expect(tierRule('hot', TIERS[0])).toBe('The Scoop: #1 in the category');
    expect(tierRule('hot', TIERS[1])).toBe('Top 0.1% of the category');
    expect(tierRule('hot', TIERS[5])).toBe('Anywhere else on the list');
    expect(tierRule('spike', TIERS[1])).toBe('the exact story');
    expect(tierRule('pulse', TIERS[1])).toBe('8th+ in a row');
    expect(tierRule('pulse', TIERS[5])).toBe('1st–2nd in a row');
  });
});

describe('What\'s Hot values', () => {
  it('scales with the list: an 8,000-entry category', () => {
    expect(hotCuts(8000)).toEqual([1, 8, 80, 400, 1600, Infinity]);
    const at = (r: number) => hotValue(r, 8000);
    expect([at(1), at(2), at(8), at(9), at(80), at(81), at(400), at(401), at(1600), at(1601), at(8000)])
      .toEqual([75, 50, 50, 35, 35, 25, 25, 10, 10, 5, 5]);
  });

  it('keeps every tier on a short list, one rank each', () => {
    expect([1, 2, 3, 4, 5, 6].map((r) => hotValue(r, 6))).toEqual([75, 50, 35, 25, 10, 5]);
  });
});

describe('Pulse ladder', () => {
  it('climbs with the streak', () => {
    expect(Array.from({ length: 9 }, (_, i) => ladderValue(i + 1))).toEqual([5, 5, 10, 25, 35, 35, 35, 50, 50]);
  });
  it('12 for 12 is 402', () => expect(ladderMax(12)).toBe(402));
});

describe('edition bonus', () => {
  it('needs every section cleared', () => {
    expect(editionBonus({ hot: 'clear', pulse: 'clear', spike: 'clear' })).toBe(PERFECT_BONUS);
    expect(editionBonus({ hot: 'clear', pulse: 'miss', spike: 'clear' })).toBe(0);
    expect(editionBonus({ hot: 'clear', pulse: 'clear' })).toBe(0);
  });
});

describe('What\'s Hot matching', () => {
  const { hot, order } = hotStart(edition);
  const list = hot[order[0]];

  it('plays the same categories in the same order for everyone', () => {
    expect(hotStart(edition).order).toEqual(order);
    expect(order.length).toBeGreaterThan(0);
  });

  it('matches exactly, ignoring case and accents', () => {
    const top = list[0];
    expect(localMatch(list, top.n.toUpperCase())).toMatchObject({ n: top.n, rank: 1, exact: true });
  });

  it('forgives a small typo on a longer name, but not as exact', () => {
    const long = list.find((x) => norm(x.n).length >= 9)!;
    const typo = long.n.slice(0, -1) + (long.n.endsWith('x') ? 'y' : 'x');
    expect(localMatch(list, typo)).toMatchObject({ n: long.n, exact: false });
  });

  it('rejects what isn\'t on the list', () => {
    expect(localMatch(list, 'zzzz not a real answer')).toBeNull();
  });

  it('server buckets judge a guess the same way as the full list', () => {
    const buckets = hotKeyBuckets(list);
    for (const it of list.slice(0, 10)) {
      const q = norm(it.n);
      expect(matchKeys(buckets[q.slice(0, 2)] ?? [], q)).toMatchObject({ n: it.n, rank: it.rank, exact: true });
    }
  });
});

describe('replay', () => {
  it('What\'s Hot: The Scoop in every category is a perfect 602', () => {
    const { hot, order } = hotStart(edition);
    const answers = Array.from({ length: CAPS.hot }, (_, i) => hot[order[i % order.length]][i < order.length ? 0 : 1].n);
    const log = replay(edition, 'hot', answers);
    expect(log.right).toBe(CAPS.hot);
    expect(log.end).toBe('clear');
    // Rounds past the number of categories repeat one, so they take its #2.
    const expected = answers.reduce((s, _, i) => s + (i < order.length ? 75 : hotValue(2, hot[order[i % order.length]].length)), 0) + PERFECT_SECTION;
    expect(log.points).toBe(expected);
  });

  it('What\'s Hot: misses, timeouts and repeats score 0', () => {
    const { hot, order } = hotStart(edition);
    const top = hot[order[0]][0].n;
    const log = replay(edition, 'hot', [top, 'zzzz nope', TIMEOUT]);
    expect(log.entries.map((e) => e.pts)).toEqual([75, 0, 0]);
    expect(log.end).toBe('quit');
    expect(log.streak).toBe(0); // no streaks outside Pulse
  });

  it('Pulse: every guess right is 402, clear, streak 12', () => {
    const { deck } = pulseStart(edition);
    let { a, b } = pulseStart(edition);
    const answers: string[] = [];
    for (let i = 0; i < capFor(edition, 'pulse'); i++) {
      answers.push(pulseCorrect(a, b, true) ? 'up' : 'down');
      a = b; b = deck.pop()!;
    }
    const log = replay(edition, 'pulse', answers);
    expect(log).toMatchObject({ end: 'clear', right: 12, streak: 12, points: 402 });
    expect(log.points).toBe(sectionMax(edition, 'pulse') + PERFECT_SECTION);
  });

  it('Pulse: a wrong guess resets the streak', () => {
    const { deck } = pulseStart(edition);
    let { a, b } = pulseStart(edition);
    const answers: string[] = [];
    for (let i = 0; i < 4; i++) {
      const right = pulseCorrect(a, b, true) ? 'up' : 'down';
      answers.push(i === 2 ? (right === 'up' ? 'down' : 'up') : right);
      a = b; b = deck.pop()!;
    }
    // A tie counts either way, so only check when the flipped guess is really wrong.
    const log = replay(edition, 'pulse', answers);
    if (!log.entries[2].ok) expect(log.entries.map((e) => e.pts)).toEqual([5, 5, 0, 5]);
  });

  it('Spike: naming every story exactly is 402', () => {
    const answers = spikeStart(edition).slice(0, capFor(edition, 'spike')).map((s) => s.n);
    const log = replay(edition, 'spike', answers);
    expect(log).toMatchObject({ end: 'clear', right: answers.length, points: answers.length * 50 + PERFECT_SECTION });
  });

  it('Spike clues are other stories from the day, never a spike story', () => {
    const spikes = new Set(edition.spike.map((x) => norm(x.n)));
    for (const s of spikeStart(edition)) {
      const { list } = spikeClues(edition, s);
      expect(list.length).toBeGreaterThanOrEqual(3);
      expect(list.length).toBeLessThanOrEqual(SPIKE_CLUES);
      for (const c of list) expect(spikes.has(norm(c.n))).toBe(false);
      expect(new Set(list.map((c) => c.v)).size).toBe(list.length); // one article listed under two names shows once
      expect(list.map((c) => c.v)).toEqual([...list.map((c) => c.v)].sort((x, y) => y - x));
    }
  });

  it('Spike: naming a clue scores nothing, even one ranked close enough to count as a near miss', () => {
    const order = spikeStart(edition);
    // The first question with a clue within 3 ranks of the answer (worth 35 if it weren't a clue).
    const i = order.findIndex((s) => spikeClues(edition, s).list.some((c) => Math.abs(rankOn(edition, c.v) - rankOn(edition, spikeViews(s))) <= 3));
    expect(i).toBeGreaterThanOrEqual(0);
    const s = order[i], clue = spikeClues(edition, s).list.find((c) => Math.abs(rankOn(edition, c.v) - rankOn(edition, spikeViews(s))) <= 3)!;
    const log = replay(edition, 'spike', [...order.slice(0, i).map((x) => x.n), clue.n]);
    expect(log.entries[i]).toMatchObject({ ok: false, pts: 0, note: 'A clue, not the answer' });
  });

  it('refuses bad runs', () => {
    expect(() => replay(edition, 'pulse', ['sideways'])).toThrow(InvalidRun);
    expect(() => replay(edition, 'hot', Array(CAPS.hot + 1).fill('x'))).toThrow(InvalidRun);
    const deep = { ...edition, deep: {} } as Edition;
    expect(() => replay(deep, 'hot', ['x'])).toThrow(InvalidRun);
  });

  it('a deep edition replays from the server\'s stored matches', () => {
    const { hot, order } = hotStart(edition);
    const answers = [hot[order[0]][0].n, 'zzzz nope'];
    const hits: (HotMatch | null)[] = [{ n: hot[order[0]][0].n, v: 1, rank: 1, exact: true }, null];
    const log = replay(edition, 'hot', answers, resolverFromHits(edition, answers, hits));
    expect(log.entries.map((e) => e.pts)).toEqual([75, 0]);
  });
});
