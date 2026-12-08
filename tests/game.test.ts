// Scoring and replay (shared/game.ts). The app scores with this while you play and the Worker replays a
// filed run with it, so a change here changes every leaderboard: these pin the rules down.
import { describe, expect, it } from 'vitest';
import sample from '../src/lib/sample-edition.json';
import type { Edition, HotMatch } from '../shared/types';
import {
  CAPS, EDITION_PAR, RANKS, HOT_MAX, InvalidRun, PERFECT_BONUS, TIERS, TIMEOUT, capFor, editionBonus, hotCuts, hotKeyBuckets,
  hotStart, hotValue, ladderMax, tiersFor, ladderValue, localMatch, matchKeys, maxPoints, pulseCorrect, pulseStart, replay,
  resolverFromHits, sectionMax, tierRule, likeness, suggests, SUGGEST_AT, editsWithin, partOf, listFromBuckets, prepHot,
  deskLadder, rankFor, rankRange, reachableHot,
} from '../shared/game';
import { norm } from '../shared/format';

const edition = sample as unknown as Edition;

describe('tiers', () => {
  it('every section tops out at The Scoop (75)', () => {
    expect(maxPoints('hot')).toBe(75);
    expect(maxPoints('pulse')).toBe(75);
    expect(HOT_MAX).toBe(8 * 75);
  });

  it('describes each tier for the scoring key', () => {
    expect(tierRule('hot', TIERS[0])).toBe('The Scoop: #1 in the category');
    expect(tierRule('hot', TIERS[1])).toBe('Top 0.1% (at least #2–5)');
    expect(tierRule('hot', TIERS[2])).toBe('Top 1% of the category');
    expect(tierRule('hot', TIERS[4])).toBe('Anywhere else on the list');
    expect(tiersFor('hot').map((t) => t.min)).toEqual([75, 50, 35, 25, 10]);
    expect(tierRule('pulse', TIERS[0])).toBe('7th+ in a row');
    expect(tierRule('pulse', TIERS[1])).toBe('5th–6th in a row');
    expect(tierRule('pulse', TIERS[2])).toBe('3rd–4th in a row');
    expect(tierRule('pulse', TIERS[3])).toBe('2nd in a row');
    expect(tierRule('pulse', TIERS[4])).toBe('1st in a row');
  });

  it('Pulse climbs the same five tiers', () => {
    expect(tiersFor('pulse').map((t) => t.min)).toEqual([75, 50, 35, 25, 10]);
  });
});

describe('What\'s Hot values', () => {
  it('scales with the list: an 8,000-entry category', () => {
    expect(hotCuts(8000)).toEqual([1, 8, 80, 1600, Infinity]);
    const at = (r: number) => hotValue(r, 8000);
    expect([at(1), at(2), at(8), at(9), at(80), at(81), at(1600), at(1601), at(8000)])
      .toEqual([75, 50, 50, 35, 35, 25, 25, 10, 10]);
  });

  it('scales with the list: a 4,500-entry category', () => {
    expect(hotCuts(4500)).toEqual([1, 5, 45, 900, Infinity]);
  });
  it('always has four 50-point answers (#2 to #5), however short the list', () => {
    expect(hotCuts(900)).toEqual([1, 5, 9, 180, Infinity]);
    expect(hotCuts(2000)).toEqual([1, 5, 20, 400, Infinity]);
    expect([1, 2, 5, 6].map((r) => hotValue(r, 900))).toEqual([75, 50, 50, 35]);
    expect(hotCuts(50)).toEqual([1, 5, 6, 10, Infinity]);
  });
  it('keeps every tier on a list too short for that', () => {
    expect([1, 2, 3, 4, 5, 6].map((r) => hotValue(r, 6))).toEqual([75, 50, 50, 35, 25, 10]);
    expect([1, 2, 3, 4, 5, 6, 7, 8].map((r) => hotValue(r, 8))).toEqual([75, 50, 50, 50, 50, 35, 25, 10]);
  });
});

describe('Pulse ladder', () => {
  it('climbs with the streak', () => {
    expect(Array.from({ length: 10 }, (_, i) => ladderValue(i + 1))).toEqual([10, 25, 35, 35, 50, 50, 75, 75, 75, 75]);
  });
  it('10 for 10 is 505', () => expect(ladderMax(10)).toBe(505));
});

describe('newsroom titles', () => {
  it('are shares of a perfect day', () => {
    expect(EDITION_PAR).toBe(600 + 505 + 150);
    expect(RANKS.map((r) => r.min)).toEqual([1050, 900, 700, 500, 300, 150, 0]);
  });
});

describe('levels', () => {
  const modes = ['hot', 'pulse'] as const;
  it('are newsroom characters, with set points for each section on a full day', () => {
    const hot = deskLadder('hot');
    expect(hot.map((r) => [r.icon, r.name, r.note])).toEqual([
      ['🕷️', 'Jameson', 'Editor-in-Chief'], ['📺', 'Burgundy', 'Anchor'], ['🐢', "O'Neil", 'Reporter'],
      ['👠', 'Bradshaw', 'Columnist'], ['📸', 'Olsen', 'Intern'],
    ]);
    expect(hot.map((r) => rankRange(r, hot))).toEqual(['500–600', '351–499', '251–350', '151–250', '0–150']);
    const pulse = deskLadder('pulse');
    expect(pulse.map((r) => rankRange(r, pulse))).toEqual(['350–505', '251–349', '151–250', '51–150', '0–50']);
    for (const m of modes) expect(deskLadder(m, edition)[0].max).toBe(sectionMax(edition, m));
    expect(rankFor(150, hot).name).toBe('Olsen');
    expect(rankFor(151, hot).name).toBe('Bradshaw');
    expect(rankFor(499, hot).name).toBe('Burgundy');
    expect(rankFor(500, hot).name).toBe('Jameson');
    expect(rankFor(50, pulse).name).toBe('Olsen');
    expect(rankFor(51, pulse).name).toBe('Bradshaw');
    expect(rankFor(350, pulse).name).toBe('Jameson');
  });
  it("scales to the day's own questions on a short day", () => {
    // one Pulse question (perfect is 10): each level at the same share of it
    expect(deskLadder('pulse', { ...edition, pulse: edition.pulse.slice(0, 2) }).map((r) => r.min)).toEqual([7, 5, 3, 1, 0]);
  });
});

describe('edition bonus', () => {
  it('needs both games cleared', () => {
    expect(editionBonus({ hot: 'clear', pulse: 'clear' })).toBe(PERFECT_BONUS);
    expect(editionBonus({ hot: 'clear', pulse: 'miss' })).toBe(0);
    expect(editionBonus({ hot: 'clear' })).toBe(0);
    // an old Spike run neither helps nor blocks it
    expect(editionBonus({ hot: 'clear', pulse: 'clear', spike: 'miss' })).toBe(PERFECT_BONUS);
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

describe('"Did you mean": autocorrect at 80% alike', () => {
  const { hot, order } = hotStart(edition);
  const list = hot[order[0]];

  it('measures how alike a guess is to an answer, on normalized text', () => {
    expect(likeness('warrenbuffet', 'warrenbuffett')).toBeCloseTo(12 / 13); // 92%
    expect(likeness('zendya', 'zendaya')).toBeCloseTo(6 / 7); // 86%
    expect(likeness('same', 'same')).toBe(1);
  });

  it('suggests at 80% or more: one wrong letter on 5+ letters, two on 10+', () => {
    expect(SUGGEST_AT).toBe(0.8);
    expect(suggests('Warren Buffet', 'warrenbuffett')).toBe(true); // 92%
    expect(suggests('Zendya', 'zendaya')).toBe(true); // 86%
    expect(suggests('Rihana', 'rihanna')).toBe(true); // 86%
    expect(suggests('leonrdo dicapro', 'leonardodicaprio')).toBe(true); // 2 off 16: 88%
    expect(suggests('abcdefgxy', 'abcdefghi')).toBe(false); // 2 off 9: 78%, still a typo (a nudge, and it counts when time's up)
    expect(suggests('anything', undefined)).toBe(false);
  });

  it('a typo carries the key it\'s a typo of, locally and from the server\'s buckets', () => {
    const long = list.find((x) => norm(x.n).length >= 10)!, k = norm(long.n);
    const typo = long.n.slice(0, -1); // one letter short
    expect(localMatch(list, typo)).toMatchObject({ n: long.n, exact: false, k });
    expect(matchKeys(hotKeyBuckets(list)[k.slice(0, 2)], norm(typo))).toMatchObject({ n: long.n, exact: false, k });
    expect(suggests(typo, k)).toBe(true);
    // Filled in with the suggestion, the name is an exact answer.
    expect(localMatch(list, long.n)).toMatchObject({ n: long.n, exact: true });
  });

});

describe('replay', () => {
  it('What\'s Hot: The Scoop in every category is a perfect 600', () => {
    const { hot, order } = hotStart(edition);
    const answers = Array.from({ length: CAPS.hot }, (_, i) => hot[order[i % order.length]][i < order.length ? 0 : 1].n);
    const log = replay(edition, 'hot', answers);
    expect(log.right).toBe(CAPS.hot);
    expect(log.end).toBe('clear');
    // Rounds past the number of categories repeat one, so they take its #2.
    const expected = answers.reduce((s, _, i) => s + (i < order.length ? 75 : hotValue(2, hot[order[i % order.length]].length)), 0);
    expect(log.points).toBe(expected);
  });

  it('What\'s Hot: misses and timeouts score 0', () => {
    const { hot, order } = hotStart(edition);
    const top = hot[order[0]][0].n;
    const log = replay(edition, 'hot', [top, 'zzzz nope', TIMEOUT]);
    expect(log.entries.map((e) => e.pts)).toEqual([75, 0, 0]);
    expect(log.end).toBe('quit');
    expect(log.streak).toBe(0); // no streaks outside Pulse
  });

  it('Pulse: every guess right is 505, clear, streak 10', () => {
    const { deck } = pulseStart(edition);
    let { a, b } = pulseStart(edition);
    const answers: string[] = [];
    for (let i = 0; i < capFor(edition, 'pulse'); i++) {
      answers.push(pulseCorrect(a, b, true) ? 'up' : 'down');
      a = b; b = deck.pop()!;
    }
    const log = replay(edition, 'pulse', answers);
    expect(log).toMatchObject({ end: 'clear', right: 10, streak: 10, points: 505 });
    expect(log.entries.at(-1)!.pts).toBe(75); // the 7th in a row on is The Scoop
    expect(log.points).toBe(sectionMax(edition, 'pulse'));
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
    if (!log.entries[2].ok) expect(log.entries.map((e) => e.pts)).toEqual([10, 25, 0, 10]);
  });

  it('refuses bad runs', () => {
    expect(() => replay(edition, 'pulse', ['sideways'])).toThrow(InvalidRun);
    expect(() => replay(edition, 'hot', Array(CAPS.hot + 1).fill('x'))).toThrow(InvalidRun);
    const deep = { ...edition, deep: {} } as Edition;
    expect(() => replay(deep, 'hot', ['x'])).toThrow(InvalidRun);
    expect(() => replay(edition, 'spike' as never, [])).toThrow(InvalidRun); // retired
  });

  it('a deep edition replays from the server\'s stored matches', () => {
    const { hot, order } = hotStart(edition);
    const answers = [hot[order[0]][0].n, 'zzzz nope'];
    const hits: (HotMatch | null)[] = [{ n: hot[order[0]][0].n, v: 1, rank: 1, exact: true }, null];
    const log = replay(edition, 'hot', answers, resolverFromHits(edition, answers, hits));
    expect(log.entries.map((e) => e.pts)).toEqual([75, 0]);
  });
});

describe('"Did you mean" for part of a longer name', () => {
  const items = (...names: string[]) => names.map((n) => ({ n, keys: [norm(n)] }));

  it('finds what was typed inside a name, typos and all', () => {
    expect(editsWithin('ukchampionship', '2026ukchampionship')).toBe(0);
    expect(editsWithin('ukchampoinship', '2026ukchampionship')).toBe(2);
    const list = items('Taylor Swift', '2026 UK Championship', 'Snooker');
    expect(partOf(list, 'uk championship')?.it.n).toBe('2026 UK Championship');
    expect(partOf(list, 'uk champion')?.it.n).toBe('2026 UK Championship');
    expect(partOf(list, 'UK Champoinship')?.it.n).toBe('2026 UK Championship'); // 2 typos in 14 letters: 86% right
  });

  it('needs 5 letters, and 8 before it forgives a typo', () => {
    const list = items('2026 UK Championship');
    expect(partOf(list, 'uk')).toBeNull();
    expect(partOf(list, 'champ')?.it.n).toBe('2026 UK Championship');
    expect(partOf(list, 'chqmp')).toBeNull(); // short and misspelled: too loose to guess at
    expect(partOf(list, 'uk chqmpionsxyz')).toBeNull(); // more than 20% wrong
  });

  it('prefers no typos, then the name the guess covers most of, then list order', () => {
    expect(partOf(items('Taylor Swift Eras Tour', 'Taylor Swift'), 'swift')?.it.n).toBe('Taylor Swift');
    expect(partOf(items('Swiftly Tilting Planet', 'Taylor Swift'), 'taylorswft')?.it.n).toBe('Taylor Swift');
    expect(partOf(items('Grand Slam', 'Grand Prix'), 'grand')?.it.n).toBe('Grand Slam');
    // The same length or shorter is a typo, not a part: typoOf's job.
    expect(partOf(items('Drake'), 'drake')).toBeNull();
  });

  it("searches a deep edition's whole category (thousands of names) in a blink", () => {
    const W = ['amber', 'brook', 'cedar', 'delta', 'ember', 'flint', 'grove', 'harbor', 'indigo', 'juniper'];
    const names = Array.from({ length: 8000 }, (_, i) => ({ n: `${W[i % 10]} ${W[Math.floor(i / 10) % 10]} ${W[Math.floor(i / 100) % 10]}son ${i}`, v: 8000 - i }));
    const list = listFromBuckets(Object.values(hotKeyBuckets(prepHot({ actor: names }).actor)));
    expect(list.length).toBe(8000);
    let t = performance.now();
    // The best-ranked of the (equally long) names with it inside: "amber brook cedarson 7210".
    expect(partOf(list, 'brook cedarson 7')?.it.n).toBe('amber brook cedarson 7210');
    expect(performance.now() - t).toBeLessThan(100);
    t = performance.now();
    expect(partOf(list, 'zzqqx wwvvy uutts')).toBeNull(); // nothing close: the slow path, mostly skipped by the letter-pair check
    expect(performance.now() - t).toBeLessThan(250);
  });
});

describe('answers that can be given', () => {
  it("drops an answer whose every name is a better-ranked answer's, so sizes, ranks and the list agree", () => {
    const cars = [
      { n: 'Toyota Corolla', v: 900, a: ['Corolla'] },
      { n: 'Toyota Corolla (E210)', v: 500 },            // reads as "Toyota Corolla": can never be typed
      { n: 'Honda Civic', v: 400 },
      { n: 'Corolla', v: 300, a: ['Toyota Corolla'] },    // both names taken
      { n: 'Toyota Corolla Cross', v: 200, a: ['Corolla'] }, // one name of its own
    ];
    const kept = reachableHot('car', cars);
    expect(kept.map((x) => x.n)).toEqual(['Toyota Corolla', 'Honda Civic', 'Toyota Corolla Cross']);
    const ranked = prepHot({ car: kept }).car;
    // every rank is in the list the app rebuilds from the stored keys
    expect(listFromBuckets(Object.values(hotKeyBuckets(ranked))).map((e) => e.rank)).toEqual([1, 2, 3]);
  });
});
