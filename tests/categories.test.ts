// What's Hot categories (shared/categories.ts): the table is consistent, and each day's 8 rotate.
import { describe, expect, it } from 'vitest';
import {
  ACTIVE_CATS, CATEGORIES, ROTATION_CATS, HOT_PER_DAY, MAX_SURGING, MIN_LIST, MIN_SEASONAL, NEWS_CATS, NEWS_PER_DAY, SEASONAL, SURGE, byDescription,
  categoryOfQuestion, familyOf, inSeason, newsCatsOf, pickCategories, repeatsOf, seasonsOf, surgeOf,
} from '../shared/categories';
import { makeRng } from '../shared/rng';
import { norm } from '../shared/format';

describe('the category table', () => {
  it('has a question, noun, kind, tag, description and Wikidata ids for every active category', () => {
    expect(ACTIVE_CATS.length).toBeGreaterThanOrEqual(30);
    for (const c of ACTIVE_CATS) {
      const d = CATEGORIES[c];
      expect([c, !!d.q, !!d.noun, !!d.kind, !!d.tag, !!d.about]).toEqual([c, true, true, true, true, true]);
      const occ = [...(d.occ ?? []), ...(d.weak ?? [])];
      expect([c, occ.length + (d.types?.length ?? 0) > 0]).toEqual([c, true]);
      expect([c, !!d.people === !!occ.length]).toEqual([c, true]); // people are sorted by occupation, things by type
      expect([c, !!d.people === !!d.words]).toEqual([c, true]); // ...and between occupations by their description
    }
  });
  it('reads a description for the category it names first', () => {
    expect(byDescription('English singer and actor', ['actor', 'music'])).toBe('music');
    expect(byDescription('United States Senator from Virginia', ['exec', 'pol'])).toBe('pol');
    expect(byDescription('American basketball player', ['sport', 'basketball'])).toBe('basketball');
    expect(byDescription('American professional wrestler', ['actor', 'fighter'])).toBe('fighter');
    expect(byDescription('American YouTuber and podcaster', ['creator', 'host'])).toBe('creator');
    // Online creators go by many names
    for (const d of ['American YouTube personality (born 1986)', 'Japanese VTuber', 'British TikTok star', 'American digital creator', 'Swedish speedrunner', 'Indian Instagram celebrity'])
      expect([d, byDescription(d, ['creator'])]).toEqual([d, 'creator']);
    expect(byDescription('American actress and singer', ['creator', 'actor'])).toBe('actor');
    expect(byDescription('member of the British royal family and Duchess of Sussex since 2018', ['actor', 'royal'])).toBe('royal');
    expect(byDescription('British businessman, chairman of the United Kingdom', ['royal', 'exec'])).toBe('exec'); // not "King" in "Kingdom"
    expect(byDescription('American landscape photographer', ['music', 'author'])).toBeUndefined();
  });
  it('puts each Wikidata id in one category', () => {
    const seen = new Map<string, string>();
    for (const c of ACTIVE_CATS) for (const id of [...(CATEGORIES[c].occ ?? []), ...(CATEGORIES[c].weak ?? []), ...(CATEGORIES[c].types ?? [])]) {
      expect([id, seen.get(id) ?? c]).toEqual([id, c]);
      seen.set(id, c);
    }
  });
  it('says under every question what counts, and still knows questions by their old wording', () => {
    for (const c of [...ROTATION_CATS, ...SEASONAL, ...NEWS_CATS]) expect([c, !!CATEGORIES[c].help]).toEqual([c, true]);
    expect(categoryOfQuestion('Name an actor or actress')).toBe('actor');
    expect(categoryOfQuestion('Name an actor or actress in the news')).toBe('actor'); // the wording before
    expect(categoryOfQuestion('Name a company, app or game in the news')).toBe('tech'); // retired
    expect(categoryOfQuestion('Name a planet')).toBeUndefined();
    // A question asked today is its own category, even where it was another one's wording before
    for (const k of Object.keys(CATEGORIES)) expect(categoryOfQuestion(CATEGORIES[k].q)).toBe(k);
    expect(categoryOfQuestion('Name an athlete or coach in the news')).toBe('newsSport');
    expect(categoryOfQuestion('Name a movie')).toBe('film'); // the wording before "What movie was trending yesterday?"
    expect(categoryOfQuestion('What movie was trending yesterday?')).toBe('film');
    expect(CATEGORIES.actor.q).toBe('What actor/actress was trending yesterday?'); // "/" for "or"
    for (const c of Object.values(CATEGORIES)) if (!c.retired) expect(c.q).not.toMatch(/ or |,/);
  });
  it('has seasons with a window and Wikidata tags, outside the rotation', () => {
    expect(SEASONAL).toEqual(expect.arrayContaining(['xmas', 'horror', 'romance']));
    for (const c of SEASONAL) {
      const { from, to, tags } = CATEGORIES[c].season!;
      expect([c, /^\d\d-\d\d$/.test(from) && /^\d\d-\d\d$/.test(to), tags.length > 0, ACTIVE_CATS.includes(c)]).toEqual([c, true, true, false]);
    }
    expect(inSeason('xmas', '2026-12-04')).toBe(true);
    expect(inSeason('xmas', '2026-11-24')).toBe(false);
    expect(inSeason('xmas', '2026-12-27')).toBe(false);
    expect(inSeason('horror', '2026-10-31')).toBe(true);
    expect(seasonsOf(['Q11424', 'Q28026639'])).toEqual(['xmas']); // a film whose genre is Christmas film
    expect(seasonsOf(['Q11424', 'Q200092', 'Q860626']).sort()).toEqual(['horror', 'romance']);
    expect(seasonsOf(['Q11424'])).toEqual([]);
  });
  it('has a different question for every category (old editions included)', () => {
    const qs = Object.values(CATEGORIES).map((d) => d.q);
    expect(new Set(qs).size).toBe(qs.length);
  });
  it('nests one level: a parent is an active category with no parent of its own', () => {
    for (const c of ACTIVE_CATS) {
      const p = CATEGORIES[c].parent;
      if (p) expect([c, ACTIVE_CATS.includes(p), CATEGORIES[p].parent]).toEqual([c, true, undefined]);
    }
  });
});

describe('the day\'s categories', () => {
  it('asks a seasonal category in season, every other day', () => {
    const sizes = { ...Object.fromEntries(ACTIVE_CATS.map((c) => [c, 5000])), xmas: MIN_SEASONAL, horror: 5000 };
    const pick = (date: string, lastAsked: Record<string, number> = {}) => pickCategories(sizes, lastAsked, makeRng(date).shuffle, { date });
    expect(pick('2026-12-04')[0]).toBe('xmas');
    expect(pick('2026-12-04', { xmas: 1 })).not.toContain('xmas'); // asked yesterday
    expect(pick('2026-12-04', { xmas: 2 })[0]).toBe('xmas');
    expect(pick('2026-12-30')).not.toContain('xmas'); // out of season
    expect(pick('2026-12-04')).not.toContain('horror');
    expect(pickCategories({ ...sizes, xmas: MIN_SEASONAL - 1 }, {}, makeRng('x').shuffle, { date: '2026-12-04' })).not.toContain('xmas');
  });
  it(`asks up to ${MAX_SURGING} categories surging today ahead of the rotation, unless asked yesterday`, () => {
    const big = Object.fromEntries(ACTIVE_CATS.map((c) => [c, 5000]));
    const lastAsked = Object.fromEntries(ACTIVE_CATS.map((c) => [c, 3]));
    lastAsked.football = 2; lastAsked.film = 2; lastAsked.music = 2; lastAsked.pol = 1;
    const surge = { football: SURGE * 2, film: SURGE + 0.5, music: SURGE, pol: SURGE * 3, actor: SURGE - 0.1 };
    const day = pickCategories(big, lastAsked, makeRng('s').shuffle, { surge });
    expect(day.slice(0, 2)).toEqual(['football', 'film']); // biggest surge first; pol was asked yesterday
    expect(day).not.toContain('music'); // a third surge waits its turn (asked 2 days ago, behind the 3-day-olds)
    expect(day).not.toContain('pol');
  });
  it(`asks ${NEWS_PER_DAY} in-the-news categories a day, oldest first, never alongside what they block`, () => {
    const big = Object.fromEntries([...ACTIVE_CATS, ...NEWS_CATS].map((c) => [c, 5000]));
    const lastAsked = { news: 1, newsStar: 1, newsSport: 2, newsPol: 3, newsBiz: 5 };
    const day = pickCategories(big, lastAsked, makeRng('n').shuffle);
    const asked = day.filter((c) => NEWS_CATS.includes(c));
    expect(asked.sort()).toEqual(['newsBiz', 'newsPol']); // the two asked longest ago
    for (const c of asked) for (const b of CATEGORIES[c].blocks ?? []) expect([c, day.some((d) => familyOf(d) === familyOf(b))]).toEqual([c, false]);
    expect(day.length).toBe(HOT_PER_DAY);
    // without the news (GDELT down), the day is all rotation
    expect(pickCategories(Object.fromEntries(ACTIVE_CATS.map((c) => [c, 5000])), {}, makeRng('n').shuffle).some((c) => NEWS_CATS.includes(c))).toBe(false);
  });
  it('asks Twitch in rotation, never on a day with "Name a YouTuber, streamer or influencer"', () => {
    expect(ROTATION_CATS).toContain('twitch');
    expect(ACTIVE_CATS).not.toContain('twitch'); // nothing from Wikipedia is sorted into it, Claude included
    const sizes = Object.fromEntries(ROTATION_CATS.map((c) => [c, 5000]));
    for (const seed of ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h']) {
      const recent = Object.fromEntries(ROTATION_CATS.map((c) => [c, 1]));
      const day = pickCategories(sizes, { ...recent, twitch: 9, creator: 9 }, makeRng(seed).shuffle); // both due, the rest not
      expect([seed, day.includes('twitch') && day.includes('creator')]).toEqual([seed, false]);
      expect(day.includes('twitch') || day.includes('creator')).toBe(true);
    }
    // without the day's snapshots (no list), it sits out
    expect(pickCategories(Object.fromEntries(ACTIVE_CATS.map((c) => [c, 5000])), { creator: 1 }, makeRng('t').shuffle)).not.toContain('twitch');
  });
  it('knows which in-the-news questions an item answers', () => {
    expect(newsCatsOf('soccer').sort()).toEqual(['news', 'newsSport']);
    expect(newsCatsOf('pol').sort()).toEqual(['news', 'newsPol']);
    expect(newsCatsOf('company')).toEqual(['newsBiz']);
    expect(newsCatsOf('exec').sort()).toEqual(['news', 'newsBiz']);
    expect(newsCatsOf('film')).toEqual([]);
    expect(newsCatsOf('music').sort()).toEqual(['news', 'newsStar']);
    expect(newsCatsOf('band')).toEqual([]); // part of music, but not a person (Dec 4: the band Whitehouse as "a person in the news")
  });
  it("finds the categories whose top answers repeat the last days' (Jensen Huang, Dec 3 then Dec 4)", () => {
    const recent = new Set(['Warren Buffett', 'Jensen Huang', 'Jeff Bezos', 'Michael Caine'].map(norm));
    const tops = {
      newsBiz: ['Nvidia', 'Jensen Huang', 'Google', 'Instagram'],
      news: ['Donald Trump', 'Andy Burnham', 'Alice Huang', 'Jensen Huang'], // 4th: not a top answer
      game: ['Grand Theft Auto VI', 'Grand Theft Auto', "Marvel's Iron Man"],
      actor: ['michael caine', 'Chi McBride'], // names compare normalized
    };
    expect([...repeatsOf(tops, recent, norm)].sort()).toEqual(['actor', 'newsBiz']);
  });
  it('makes a category whose answers repeat wait, and asks it only if there are too few others', () => {
    const big = Object.fromEntries([...ROTATION_CATS, ...NEWS_CATS, 'xmas'].map((c) => [c, 5000]));
    const pick = (repeats: string[], sizes = big) => pickCategories(sizes, {}, makeRng('r').shuffle, { date: '2026-12-04', repeats: new Set(repeats) });
    expect(pick([])).toContain('xmas');
    const day = pick(['xmas', 'newsBiz', 'news', 'film']);
    expect(day.length).toBe(HOT_PER_DAY);
    for (const c of ['xmas', 'newsBiz', 'news', 'film']) expect([c, day.includes(c)]).toEqual([c, false]);
    expect(day.filter((c) => NEWS_CATS.includes(c)).length).toBe(NEWS_PER_DAY); // other in-the-news ones instead
    // Only 8 lists big enough, 2 of them repeating: those 2 are still asked, last.
    const few = Object.fromEntries(ROTATION_CATS.map((c) => [c, 10]));
    const eight = ROTATION_CATS.filter((c) => !CATEGORIES[c].parent && !CATEGORIES[c].source).slice(0, 8);
    for (const c of eight) few[c] = 5000;
    const filled = pick([eight[0], eight[1]], few);
    expect(filled.length).toBe(HOT_PER_DAY);
    expect(filled.slice(-2).sort()).toEqual([eight[0], eight[1]].sort());
  });
  it('measures a surge against the median of the days before', () => {
    expect(surgeOf(300, [100, 90, 110, 100, 1000])).toBe(3);
    expect(surgeOf(300, [100, 100, 100, 100])).toBeUndefined(); // too little history
    expect(surgeOf(100, [0, 0, 0, 0, 0])).toBeUndefined();
  });

  const big = Object.fromEntries(ACTIVE_CATS.map((c) => [c, 5000]));
  const shuffle = makeRng('2026-12-05cats').shuffle;

  it(`asks ${HOT_PER_DAY}, at most one of a family`, () => {
    const day = pickCategories(big, {}, shuffle);
    expect(day.length).toBe(HOT_PER_DAY);
    expect(new Set(day.map(familyOf)).size).toBe(HOT_PER_DAY);
  });
  it('asks the ones asked longest ago first, and never-asked ones before those', () => {
    const lastAsked = Object.fromEntries(ACTIVE_CATS.map((c, i) => [c, 1 + (i % 7)]));
    delete lastAsked.anime; delete lastAsked.game;
    const day = pickCategories(big, lastAsked, makeRng('x').shuffle);
    expect(day.slice(0, 2).sort()).toEqual(['anime', 'game']);
    expect(day.every((c) => c === 'anime' || c === 'game' || lastAsked[c] >= 6)).toBe(true);
  });
  it('rotates: a week of days, each skipping what the last few asked', () => {
    const lastAsked: Record<string, number> = {}, seen = new Set<string>();
    for (let d = 0; d < 7; d++) {
      const day = pickCategories(big, lastAsked, makeRng(`d${d}`).shuffle);
      for (const c of Object.keys(lastAsked)) lastAsked[c]++;
      for (const c of day) { expect([d, c, (lastAsked[c] ?? 99) >= 3]).toEqual([d, c, true]); lastAsked[c] = 1; seen.add(c); }
    }
    expect(seen.size).toBeGreaterThanOrEqual(30); // nearly every category within a week
  });
  it(`skips lists under ${MIN_LIST} entries, and drops the family rule rather than ask fewer than ${HOT_PER_DAY}`, () => {
    const sizes = { ...Object.fromEntries(ACTIVE_CATS.map((c) => [c, 10])), sport: 5000, soccer: 5000, football: 5000, basketball: 5000, baseball: 5000, fighter: 5000, music: 5000, band: MIN_LIST };
    const day = pickCategories(sizes, {}, shuffle);
    expect(day.length).toBe(HOT_PER_DAY);
    expect(day.every((c) => sizes[c as keyof typeof sizes] >= MIN_LIST)).toBe(true);
  });
});
