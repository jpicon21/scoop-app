// What's Hot categories (shared/categories.ts): the table is consistent, and each day's 8 rotate.
import { describe, expect, it } from 'vitest';
import { ACTIVE_CATS, CATEGORIES, HOT_PER_DAY, MIN_LIST, byDescription, familyOf, pickCategories } from '../shared/categories';
import { makeRng } from '../shared/rng';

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
    const sizes = { ...Object.fromEntries(ACTIVE_CATS.map((c) => [c, 10])), sport: 5000, soccer: 5000, football: 5000, basketball: 5000, baseball: 5000, fighter: 5000, music: 5000, band: 600 };
    const day = pickCategories(sizes, {}, shuffle);
    expect(day.length).toBe(HOT_PER_DAY);
    expect(day.every((c) => sizes[c as keyof typeof sizes] >= MIN_LIST)).toBe(true);
  });
});
