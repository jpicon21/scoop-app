// Scoring and replay (shared/game.ts). The app scores with this while you play and the Worker replays a
// filed run with it, so a change here changes every leaderboard: these pin the rules down.
import { describe, expect, it } from 'vitest';
import sample from '../src/lib/sample-edition.json';
import type { Edition, HotMatch } from '../shared/types';
import {
  CAPS, HOT_MAX, InvalidRun, PERFECT_BONUS, TIERS, TIMEOUT, capFor, editionBonus, hotCuts, hotKeyBuckets,
  hotStart, hotValue, ladderMax, SPIKE_EXACT, tiersFor, ladderValue, localMatch, matchKeys, maxPoints, pulseCorrect, pulseStart, replay,
  rankOn, resolverFromHits, sectionMax, SPIKE_CLUES, SPIKE_REACH, spikeClues, spikeOptions, spikeScore, spikeStart, spikeViews, matchHot, tierRule, dayTopics, likeness, suggests, typoOf, SUGGEST_AT,
  HINT_COST, HINT_MAX, hintLeaks, spikeHeadline, spikeHints, editsWithin, partOf, listFromBuckets, prepHot,
  deskLadder, rankFor, rankRange,
} from '../shared/game';
import { norm } from '../shared/format';

const edition = sample as unknown as Edition;

describe('tiers', () => {
  it('every section tops out at The Scoop (75)', () => {
    expect(maxPoints('hot')).toBe(75);
    expect(maxPoints('pulse')).toBe(75);
    expect(maxPoints('spike')).toBe(75);
    expect(SPIKE_EXACT).toBe(75);
    expect(HOT_MAX).toBe(8 * 75);
  });

  it('describes each tier for the scoring key', () => {
    expect(tierRule('hot', TIERS[0])).toBe('The Scoop: #1 in the category');
    expect(tierRule('hot', TIERS[1])).toBe('Top 0.1% of the category');
    expect(tierRule('hot', TIERS[2])).toBe('Top 1% of the category');
    expect(tierRule('hot', TIERS[4])).toBe('Anywhere else on the list');
    expect(tiersFor('hot').map((t) => t.min)).toEqual([75, 50, 35, 25, 10]); // no 5: any right answer is worth 10+
    expect(tierRule('spike', TIERS[0])).toBe('the exact story');
    expect(tierRule('pulse', TIERS[0])).toBe('10th in a row');
    expect(tierRule('pulse', TIERS[1])).toBe('8th–9th in a row');
    expect(tierRule('pulse', TIERS[5])).toBe('1st–2nd in a row');
  });

  it('Spike: the exact story (75), then within 3, 10, 25 and 100 ranks', () => {
    expect(tiersFor('spike').map((t) => [t.min, t.spike])).toEqual([[75, -1], [50, 3], [35, 10], [25, 25], [10, 100]]);
    expect(tierRule('spike', TIERS[1])).toBe('within 3 ranks');
    expect(tierRule('spike', TIERS[4])).toBe('within 100 ranks');
    expect(tiersFor('pulse').map((t) => t.min)).toEqual([75, 50, 35, 25, 10, 5]);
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
  it('keeps every tier on a short list, one rank each', () => {
    expect([1, 2, 3, 4, 5, 6].map((r) => hotValue(r, 6))).toEqual([75, 50, 35, 25, 10, 10]);
  });
});

describe('Pulse ladder', () => {
  it('climbs with the streak', () => {
    expect(Array.from({ length: 10 }, (_, i) => ladderValue(i + 1))).toEqual([5, 5, 10, 25, 35, 35, 35, 50, 50, 75]);
  });
  it('10 for 10 is 325', () => expect(ladderMax(10)).toBe(325));
});

describe('levels', () => {
  const modes = ['hot', 'spike', 'pulse'] as const;
  it("are newsroom characters, on What's Hot's scale in every section", () => {
    const hot = deskLadder('hot');
    expect(hot.map((r) => [r.icon, r.name, r.note])).toEqual([
      ['🕷️', 'Jameson', 'Editor-in-Chief'], ['📺', 'Burgundy', 'Anchor'], ['🐢', "O'Neil", 'Reporter'],
      ['👠', 'Bradshaw', 'Columnist'], ['📸', 'Olsen', 'Intern'],
    ]);
    expect(hot.map((r) => rankRange(r, hot))).toEqual(['499–600', '265–498', '160–264', '90–159', '0–89']);
    const spike = deskLadder('spike'), pulse = deskLadder('pulse');
    expect(spike.map((r) => rankRange(r, spike))).toEqual(['374–450', '199–373', '120–198', '68–119', '0–67']);
    expect(pulse.map((r) => rankRange(r, pulse))).toEqual(['270–325', '144–269', '87–143', '49–86', '0–48']);
    // the same share of a perfect score starts each level, within rounding
    for (const m of modes) {
      const l = deskLadder(m, edition), best = sectionMax(edition, m);
      expect(l[0].max).toBe(best);
      for (let i = 0; i < l.length - 1; i++) expect(Math.abs(l[i].min / best - hot[i].min / HOT_MAX)).toBeLessThan(0.5 / best + 1e-9);
    }
    // an average answer of 31 is the top end of Reporter; a little better is Anchor
    expect(rankFor(8 * 31, hot).name).toBe("O'Neil");
    expect(rankFor(8 * 34, hot).name).toBe('Burgundy');
    expect(rankFor(498, hot).name).toBe('Burgundy');
    expect(rankFor(499, hot).name).toBe('Jameson');
  });
  it("scales to the day's own questions on a short day", () => {
    const l = deskLadder('spike', { ...edition, spike: edition.spike.slice(0, 2) }); // only 2 spikes that day: perfect is 150
    expect(l.map((r) => r.min)).toEqual([125, 66, 40, 23, 0]);
    // one Pulse question (perfect is 5): the levels that round together keep the higher one
    expect(deskLadder('pulse', { ...edition, pulse: edition.pulse.slice(0, 2) }).map((r) => [r.name, r.min])).toEqual([['Jameson', 4], ['Burgundy', 2], ['O\'Neil', 1], ['Olsen', 0]]);
  });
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

  it('Spike: a typo of a story on the day\'s list, with its key', () => {
    const topics = dayTopics(edition), story = topics.find((t) => norm(t.n).length >= 10)!;
    expect(typoOf(topics, story.n.slice(0, -1))).toMatchObject({ it: { n: story.n }, k: norm(story.n) });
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

  it('the same answer can be used again, and counts each time (Spike: one story named for two spikes)', () => {
    const [s0, s1] = spikeStart(edition), named = s0.n;
    const spikeLog = replay(edition, 'spike', [named, named]);
    expect(spikeLog.entries[0].pts).toBe(75);
    expect(spikeLog.entries[1].pts).toBe(spikeScore(edition, s1, matchHot(dayTopics(edition), named)!).value);
    expect(spikeLog.entries[1].note).not.toBe('Already used');
  });

  it('What\'s Hot: misses and timeouts score 0', () => {
    const { hot, order } = hotStart(edition);
    const top = hot[order[0]][0].n;
    const log = replay(edition, 'hot', [top, 'zzzz nope', TIMEOUT]);
    expect(log.entries.map((e) => e.pts)).toEqual([75, 0, 0]);
    expect(log.end).toBe('quit');
    expect(log.streak).toBe(0); // no streaks outside Pulse
  });

  it('Pulse: every guess right is 325, clear, streak 10', () => {
    const { deck } = pulseStart(edition);
    let { a, b } = pulseStart(edition);
    const answers: string[] = [];
    for (let i = 0; i < capFor(edition, 'pulse'); i++) {
      answers.push(pulseCorrect(a, b, true) ? 'up' : 'down');
      a = b; b = deck.pop()!;
    }
    const log = replay(edition, 'pulse', answers);
    expect(log).toMatchObject({ end: 'clear', right: 10, streak: 10, points: 325 });
    expect(log.entries.at(-1)!.pts).toBe(75); // the 10th in a row is The Scoop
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
    if (!log.entries[2].ok) expect(log.entries.map((e) => e.pts)).toEqual([5, 5, 0, 5]);
  });

  it('Spike: 6 questions; naming every story exactly is 450', () => {
    const answers = spikeStart(edition).slice(0, capFor(edition, 'spike')).map((s) => s.n);
    const log = replay(edition, 'spike', answers);
    expect(answers.length).toBe(CAPS.spike);
    expect(log).toMatchObject({ end: 'clear', right: 6, points: 6 * 75 });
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
    // The first question with a clue within 3 ranks of the answer (worth 50 if it weren't a clue).
    const i = order.slice(0, CAPS.spike).findIndex((s) => spikeClues(edition, s).list.some((c) => Math.abs(rankOn(edition, c.v) - rankOn(edition, spikeViews(s))) <= 3));
    expect(i).toBeGreaterThanOrEqual(0);
    const s = order[i], clue = spikeClues(edition, s).list.find((c) => Math.abs(rankOn(edition, c.v) - rankOn(edition, spikeViews(s))) <= 3)!;
    const log = replay(edition, 'spike', [...order.slice(0, i).map((x) => x.n), clue.n]);
    expect(log.entries[i]).toMatchObject({ ok: false, pts: 0, note: 'A clue, not the answer' });
  });

  it('Spike review: every story within 100 ranks of the real one, each worth what the run would score', () => {
    const order = spikeStart(edition);
    for (const [i, s] of order.slice(0, CAPS.spike).entries()) {
      const real = rankOn(edition, spikeViews(s)), opts = spikeOptions(edition, s);
      expect(opts.filter((o) => o.n === s.n)).toMatchObject([{ pts: SPIKE_EXACT, note: `#${real}` }]);
      for (const o of opts) expect(Math.abs(Number(o.note!.replace(/\D+/g, '')) - real)).toBeLessThanOrEqual(SPIKE_REACH);
      expect(opts.length).toBe(dayTopics(edition).filter((t) => t.n === s.n || Math.abs(rankOn(edition, t.v) - real) <= SPIKE_REACH).length);
      // Same points as naming it in a run (after the earlier questions, answered exactly).
      for (const o of opts.filter((_, k) => k % 15 === 0)) {
        if (order.slice(0, i).some((x) => x.n === o.n)) continue;
        const log = replay(edition, 'spike', [...order.slice(0, i).map((x) => x.n), o.n]);
        expect([o.n, log.entries[i].pts]).toEqual([o.n, o.pts]);
      }
    }
    expect(spikeOptions(edition, order[0], order[0].n).find((o) => o.picked)?.n).toBe(order[0].n);
  });
  it('Spike review: most points first, the real story on top, and within a tier the nearest first', () => {
    for (const s of spikeStart(edition).slice(0, CAPS.spike)) {
      const real = rankOn(edition, spikeViews(s)), opts = spikeOptions(edition, s);
      expect(opts[0]).toMatchObject({ n: s.n, pts: SPIKE_EXACT });
      const off = (o: { note?: string }) => Math.abs(Number(o.note!.replace(/\D+/g, '')) - real);
      for (let k = 1; k < opts.length; k++) {
        const a = opts[k - 1], b = opts[k];
        expect(a.pts! >= b.pts!).toBe(true);
        if (a.pts === b.pts && k > 1) expect(off(a) <= off(b)).toBe(true);
      }
    }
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

describe('Spike hints and questions', () => {
  const spike = (n: string, more: Partial<Edition['spike'][number]> = {}) => ({ n, s: n.replace(/ /g, '_'), d: [1, 2, 3], ...more });

  it('shows 3 clues, and 2 hints at 2 points each', () => {
    expect(SPIKE_CLUES).toBe(3);
    expect([HINT_MAX, HINT_COST]).toEqual([2, 2]);
  });

  it('asks what kind of story caused the spike', () => {
    expect(spikeHeadline(edition, spike('Zzz Nobody', { k: 'athlete' }))).toBe('What athlete caused this spike?');
    expect(spikeHeadline(edition, spike('Zzz Nobody', { k: 'political figure' }))).toBe('What political figure caused this spike?');
    expect(spikeHeadline(edition, spike('Zzz Nobody', { k: 'person' }))).toBe('Who caused this spike?');
    // A kind not on the list, and no What's Hot category: the plain question.
    expect(spikeHeadline(edition, spike('Zzz Nobody', { k: 'sandwich' }))).toBe('Whose spike is this?');
    // No kind from Claude: the story's What's Hot category, if it has one.
    const [cat, list] = Object.entries(edition.hot).find(([c]) => c === 'sport')!;
    expect(cat).toBe('sport');
    expect(spikeHeadline(edition, spike(list[0].n))).toBe('What athlete caused this spike?');
  });

  it("catches a hint that gives the name away", () => {
    expect(hintLeaks('Taylor Swift', 'Fans call themselves Swifties.')).toBe(true);
    expect(hintLeaks('Taylor Swift', 'She sang about TAYLOR-made love.')).toBe(true);
    expect(hintLeaks('Grammy Awards', 'A yearly awards night.')).toBe(true);
    expect(hintLeaks('Beyoncé', 'Beyonce headlined Coachella.')).toBe(true);
    expect(hintLeaks('Taylor Swift', 'A pop star whose Eras Tour broke records.')).toBe(false);
    expect(hintLeaks('The Bear (TV series)', 'A drama set in a Chicago sandwich shop, about a TV chef.')).toBe(false);
  });

  it("gives Claude's hints, falling back to the name's shape and initials", () => {
    expect(spikeHints(spike('Sabrina Carpenter'))).toEqual(['2 words: 7 and 9 letters.', 'Its words start with S, C.']);
    expect(spikeHints(spike('Oppenheimer (film)'))).toEqual(['One word, 11 letters.', 'It starts with “OP”.']);
    expect(spikeHints(spike('Super Bowl LX'))).toEqual(['3 words: 5, 4 and 2 letters.', 'Its words start with S, B, L.']);
    expect(spikeHints(spike('Taylor Swift', { h: ['An American pop star.', 'Her Eras Tour broke records.'] }))).toEqual(['An American pop star.', 'Her Eras Tour broke records.']);
    // One that names her (or is blank) is swapped for the name's own hint; the other stays.
    expect(spikeHints(spike('Taylor Swift', { h: ['Taylor is a pop star.', 'Her Eras Tour broke records.'] }))).toEqual(['2 words: 6 and 5 letters.', 'Her Eras Tour broke records.']);
    expect(spikeHints(spike('Taylor Swift', { h: ['An American pop star.', ''] }))).toEqual(['An American pop star.', 'Its words start with T, S.']);
  });

  it('each hint takes 2 points off the score so far, which never goes below 0; the questions keep their own points', () => {
    const order = spikeStart(edition), cap = capFor(edition, 'spike');
    const answers = order.slice(0, cap).map((s) => s.n);
    const hints = [2, 1, 0, 0, 0, 1];
    const log = replay(edition, 'spike', answers, undefined, hints);
    expect(log.entries.map((e) => e.pts)).toEqual(Array(cap).fill(75));
    expect(log.entries.map((e) => e.hints ?? 0)).toEqual(hints);
    // Q1's hints are taken at 0 points, so they're free; Q2's and Q6's cost 2 each.
    expect(log.entries.map((e) => e.hintCost)).toEqual([0, 2, undefined, undefined, undefined, 2]);
    expect(log).toMatchObject({ end: 'clear', hints: 4, hintCost: 4, points: 6 * 75 - 2 * HINT_COST });
    // Hints on a miss still cost what there is to take, and never more.
    expect(replay(edition, 'spike', [TIMEOUT, TIMEOUT], undefined, [2, 2])).toMatchObject({ points: 0, hints: 4, hintCost: 0 });
    expect(replay(edition, 'spike', [answers[0], TIMEOUT], undefined, [0, 2]).points).toBe(75 - 2 * HINT_COST);
    expect(replay(edition, 'spike', [answers[0], TIMEOUT, TIMEOUT], undefined, [0, 2, 2]).points).toBe(75 - 4 * HINT_COST);
    // No hints: no `hints` on the log.
    expect(replay(edition, 'spike', answers).hints).toBeUndefined();
  });

  it('a score is never below 0, at any point of a run', () => {
    const order = spikeStart(edition), cap = capFor(edition, 'spike');
    for (let mask = 0; mask < 64; mask++) {
      const answers = order.slice(0, cap).map((s, i) => (mask >> i) & 1 ? s.n : TIMEOUT);
      const log = replay(edition, 'spike', answers, undefined, Array(cap).fill(HINT_MAX));
      let run = 0;
      for (const e of log.entries) { run -= e.hintCost ?? 0; expect(run).toBeGreaterThanOrEqual(0); run += e.pts; }
      expect(log.points).toBeGreaterThanOrEqual(0);
    }
  });

  it('refuses hints that could not have been taken', () => {
    const answers = spikeStart(edition).slice(0, 2).map((s) => s.n);
    expect(() => replay(edition, 'spike', answers, undefined, [HINT_MAX + 1, 0])).toThrow(InvalidRun);
    expect(() => replay(edition, 'spike', answers, undefined, [-1, 0])).toThrow(InvalidRun);
    expect(() => replay(edition, 'spike', answers, undefined, [0.5, 0])).toThrow(InvalidRun);
    expect(() => replay(edition, 'spike', answers, undefined, [0, 0, 1])).toThrow(InvalidRun); // more than the answers
    expect(() => replay(edition, 'pulse', ['up'], undefined, [1])).toThrow(InvalidRun);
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

  it('is fast enough to run on every guess against the whole day', () => {
    const topics = dayTopics(edition), t = performance.now();
    partOf(topics, 'zzzqqq zzzqqq xx'); // no match: every key is checked with typos allowed
    expect(performance.now() - t).toBeLessThan(150);
  });
});
