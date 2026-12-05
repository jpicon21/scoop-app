// The Worker's edition builder (worker/build.ts) against a fake Wikimedia and Wikidata: filtering, the top
// story, Pulse and Spike, and the subrequest budget. (Was scripts/test-build.mjs.)
import { afterEach, describe, expect, it, vi } from 'vitest';
import { buildEdition, classify, type Entity } from '../worker/build';

const TOP: [string, number][] = [
  ['Main_Page', 3842467], ['Warren_Buffett', 1903088], ['Michael_Caine', 1542466], ['Special:Search', 728407],
  ['Avengers:_Doomsday', 61164], ['XNXX', 24743], ['Deaths_in_2026', 170921], ['Shooting_of_Someone', 50000],
  ['Taylor_Swift', 12087], ['The_Beach_Boys', 19417], ['Grand_Theft_Auto_VI', 67849], ['Chuck_Schumer', 43294],
  ['Haloti_Ngata', 83190], ['Slow_Horses', 13099], ['Cat', 14056], ['Some_Performer', 90000],
];
/** title: [QID, label, P31 (instance of), P106 (occupation), aliases] */
const ENT: Record<string, [string, string, string[], string[], string[]]> = {
  Warren_Buffett: ['Q47213', 'Warren Buffett', ['Q5'], ['Q43845'], ['Oracle of Omaha']],
  Michael_Caine: ['Q123', 'Michael Caine', ['Q5'], ['Q33999'], []],
  'Avengers:_Doomsday': ['Q200', 'Avengers: Doomsday', ['Q11424'], [], ['Avengers 5']],
  Taylor_Swift: ['Q26876', 'Taylor Swift', ['Q5'], ['Q177220'], ['Tay Tay']],
  The_Beach_Boys: ['Q300', 'The Beach Boys', ['Q215380'], [], []],
  Grand_Theft_Auto_VI: ['Q400', 'Grand Theft Auto VI', ['Q7889'], [], ['GTA 6']],
  Chuck_Schumer: ['Q500', 'Chuck Schumer', ['Q5'], ['Q82955'], []],
  Haloti_Ngata: ['Q600', 'Haloti Ngata', ['Q5'], ['Q19204627'], []],
  Slow_Horses: ['Q700', 'Slow Horses', ['Q5398426'], [], []],
  Cat: ['Q146', 'cat', ['Q16521'], [], []],
  // An adult performer: an actor by one occupation, but kept out by the other.
  Some_Performer: ['Q900', 'Some Performer', ['Q5'], ['Q33999', 'Q488111'], []],
};
const byQ = Object.fromEntries(Object.entries(ENT).map(([t, [q, l, p31, p106, al]]) => [q, { t, l, p31, p106, al }]));
const claim = (ids: string[]) => ids.map((id) => ({ mainsnak: { datavalue: { value: { id } } } }));

/** A month of daily views by title: flat for Cat (no spike), a jump in the last few days for everything else. */
const SPIKY = (t: string) => Array.from({ length: 31 }, (_, i) => (t === 'Cat' ? 1000 : i > 26 ? 50000 : 500));

function fakeWikimedia(month: (title: string) => number[] = SPIKY) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (input: string | URL) => {
    const url = String(input);
    calls.push(url);
    const ok = (j: unknown) => new Response(JSON.stringify(j), { status: 200 });
    if (url.includes('/top/')) return ok({ items: [{ articles: TOP.map(([article, views]) => ({ article, views })) }] });
    if (url.includes('/per-article/')) {
      const t = decodeURIComponent(url.split('/user/')[1].split('/')[0]);
      return ok({ items: month(t).map((views) => ({ views })) });
    }
    if (url.includes('en.wikipedia.org/w/api.php')) {
      const titles = decodeURIComponent(new URL(url).searchParams.get('titles')!).split('|');
      return ok({ query: { pages: titles.map((title) => { const e = ENT[title.replace(/ /g, '_')]; return e ? { title, pageprops: { wikibase_item: e[0] } } : { title }; }) } });
    }
    if (url.includes('wikidata.org')) {
      const ids = new URL(url).searchParams.get('ids')!.split('|');
      return ok({ entities: Object.fromEntries(ids.map((q) => { const e = byQ[q]; return [q, { labels: { en: { value: e.l } }, aliases: { en: e.al.map((value) => ({ value })) }, claims: { P31: claim(e.p31), P106: claim(e.p106) } }]; })) });
    }
    return new Response('nope', { status: 404 });
  });
  return calls;
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('buildEdition', () => {
  it('builds a filtered edition within the subrequest budget', async () => {
    const calls = fakeWikimedia();
    const { edition, calls: n } = await buildEdition(new Date('2026-12-02T00:00:00Z'), 'test');
    const names = edition.pulse.map((p) => p.n);

    expect(names.join(', ')).not.toMatch(/Main Page|XNXX|Deaths in|Search|Shooting|Some Performer/);
    expect(edition.top.n).toBe('Warren Buffett');
    expect(edition.spike.length).toBeGreaterThan(0);
    expect(edition.spike.some((s) => s.n === 'cat' || s.n === 'Cat')).toBe(false); // flat series: no spike
    expect(edition.date).toBe('2026-12-02');
    expect(n).toBe(calls.length);
    expect(n).toBeLessThanOrEqual(48);
  });
});

describe('buildEdition with Google Trends', () => {
  it('tries stories trending on Google first, up to 3 of the 6', async () => {
    fakeWikimedia();
    const trending = new Set(['Slow_Horses', 'Chuck_Schumer', 'Taylor_Swift', 'The_Beach_Boys', 'Haloti_Ngata']);
    const { edition } = await buildEdition(new Date('2026-12-02T00:00:00Z'), 'test', Infinity, { trending });
    const names = new Set(['Slow Horses', 'Chuck Schumer', 'Taylor Swift', 'The Beach Boys', 'Haloti Ngata']);
    expect(edition.spike.length).toBe(6);
    expect(edition.spike.slice(0, 3).every((s) => names.has(s.n))).toBe(true);
    expect(new Set(edition.spike.map((s) => s.n)).size).toBe(6); // no story twice
  });
  it('without it, picks as before', async () => {
    fakeWikimedia();
    const a = await buildEdition(new Date('2026-12-02T00:00:00Z'), 'test', Infinity);
    fakeWikimedia();
    const b = await buildEdition(new Date('2026-12-02T00:00:00Z'), 'test', Infinity, { trending: new Set() });
    expect(b.edition.spike.map((s) => s.n)).toEqual(a.edition.spike.map((s) => s.n));
  });
});

describe('buildEdition on a quiet day', () => {
  // Only GTA VI and Haloti Ngata spike clearly; the others rise a little, Cat least, Taylor Swift most.
  const rise: Record<string, number> = { Grand_Theft_Auto_VI: 20, Haloti_Ngata: 10, Taylor_Swift: 3, Chuck_Schumer: 2.5, Slow_Horses: 2, Cat: 1.2 };
  const quiet = (t: string) => Array.from({ length: 31 }, (_, i) => (i > 26 ? 1000 * (rise[t] ?? 1.5) : 1000));
  it('still asks 6 spikes: the clear ones, then the sharpest', async () => {
    fakeWikimedia(quiet);
    const { edition } = await buildEdition(new Date('2026-12-02T00:00:00Z'), 'test', Infinity);
    const names = edition.spike.map((s) => s.n);
    expect(names.length).toBe(6);
    expect(names.slice(0, 2).sort()).toEqual(['Grand Theft Auto VI', 'Haloti Ngata']);
    expect(names.slice(2, 5)).toEqual(['Taylor Swift', 'Chuck Schumer', 'Slow Horses']);
    expect(names).not.toContain('Cat');
  });
  it('takes a recent edition\'s story only when nothing else is left', async () => {
    fakeWikimedia();
    // Every usable story but 4 was a spike in the last week.
    const avoid = new Set(['Warren_Buffett', 'Michael_Caine', 'Avengers:_Doomsday', 'The_Beach_Boys', 'Grand_Theft_Auto_VI', 'Chuck_Schumer']);
    const { edition } = await buildEdition(new Date('2026-12-02T00:00:00Z'), 'test', Infinity, { avoid });
    const names = edition.spike.map((s) => s.n);
    expect(names.length).toBe(6);
    expect(names.slice(0, 4).sort()).toEqual(['Cat', 'Haloti Ngata', 'Slow Horses', 'Taylor Swift']); // fresh first, even flat Cat
    expect(names.slice(4).every((n) => [...avoid].some((t) => t.replace(/_/g, ' ') === n))).toBe(true);
  });
});

describe('classify', () => {
  it('sorts people by occupation and keeps adult performers out', () => {
    const e = (p31: string[], p106: string[] = []): Entity => ({ aliases: [], p31, p106 });
    expect(classify(e(['Q5'], ['Q33999']))).toEqual({ cat: 'actor', grim: false });
    expect(classify(e(['Q5'], ['Q33999', 'Q488111']))).toEqual({ grim: true }); // pornographic film actor
    expect(classify(e(['Q185529']))).toEqual({ grim: true }); // pornographic film
    expect(classify(e(['Q11424']))).toEqual({ cat: 'film', grim: false });
    // the finer categories
    expect(classify(e(['Q5'], ['Q937857']))).toEqual({ cat: 'soccer', grim: false }); // association football player
    expect(classify(e(['Q5'], ['Q17125263', 'Q33999']))).toEqual({ cat: 'creator', grim: false }); // YouTuber first, then actor
    expect(classify(e(['Q5'], ['Q1259917']))).toEqual({ cat: 'music', grim: false }); // violinist (was filed under politics)
    expect(classify(e(['Q7889']))).toEqual({ cat: 'game', grim: false }); // video game
    expect(classify(e(['Q15632617']))).toEqual({ cat: 'character', grim: false }); // fictional human
    expect(classify(e(['Q63952888']))).toEqual({ cat: 'anime', grim: false }); // anime television series
    expect(classify(e(['Q4830453']))).toEqual({ cat: 'company', grim: false });
    expect(classify(e(['Q5'], ['Q8246794x']))).toEqual({ grim: false }); // an occupation with no category
    expect(classify(e(['Q5'], ['Q36180', 'Q82955']))).toEqual({ cat: 'pol', grim: false }); // writer is weak: a politician who writes
    expect(classify(e(['Q5'], ['Q36180']))).toEqual({ cat: 'author', grim: false }); // ...but a writer and nothing else is an author
    expect(classify(e(['Q5'], ['Q947873', 'Q19204627']))).toEqual({ cat: 'football', grim: false }); // a player who presents
  });
  it('picks between a person\'s categories by what their description names first', () => {
    const p = (p106: string[], desc: string): Entity => ({ aliases: [], p31: ['Q5'], p106, desc });
    const actorSinger = ['Q177220', 'Q33999']; // singer, actor
    expect(classify(p(actorSinger, 'American actress and singer (born 1996)')).cat).toBe('actor');
    expect(classify(p(actorSinger, 'American singer, songwriter, and dancer (1958–2009)')).cat).toBe('music');
    expect(classify(p(['Q36180', 'Q82955'], 'American politician (born 1949)')).cat).toBe('pol'); // writer, politician
    expect(classify(p(['Q33999', 'Q2526255'], 'American filmmaker (born 1946)')).cat).toBe('director'); // a director who acted
    expect(classify(p(['Q33999', 'Q245068'], 'American stand-up comedian and actor')).cat).toBe('comedian');
    expect(classify(p(['Q82955', 'Q116'], 'King of the United Kingdom from 1910 to 1936')).cat).toBe('royal'); // politician, monarch
    expect(classify(p(['Q628099', 'Q42331263'], 'American college football coach')).cat).toBe('football'); // soccer coach, football coach
    expect(classify(p(['Q2066131', 'Q937857'], 'English footballer')).cat).toBe('soccer'); // athlete, soccer player
    // known for something none of their occupations' categories cover: left for Claude to sort
    expect(classify(p(['Q36180'], 'German-born theoretical physicist (1879–1955)'))).toEqual({ grim: false });
    expect(classify(p(['Q33999'], 'American comedian'))).toEqual({ grim: false }); // listed only as an actor
  });
});
