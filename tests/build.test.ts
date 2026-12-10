// The Worker's edition builder (worker/build.ts) against a fake Wikimedia and Wikidata: filtering, the top
// story, Pulse, and the subrequest budget. (Was scripts/test-build.mjs.)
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

/** `topOut` false: Wikimedia's top list for the day isn't published (404). */
function fakeWikimedia(topOut = true) {
  const calls: string[] = [];
  vi.stubGlobal('fetch', async (input: string | URL) => {
    const url = String(input);
    calls.push(url);
    const ok = (j: unknown) => new Response(JSON.stringify(j), { status: 200 });
    if (url.includes('/top/') && !topOut) return new Response('not found', { status: 404 });
    if (url.includes('/top/')) return ok({ items: [{ articles: TOP.map(([article, views]) => ({ article, views })) }] });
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
    expect(edition.spike).toEqual([]); // Spike Watch is retired: empty, for an app still open from before
    expect(edition.date).toBe('2026-12-02');
    expect(n).toBe(calls.length);
    expect(n).toBeLessThanOrEqual(48);
  });
});

describe("buildEdition without Wikimedia's top list", () => {
  it("builds from the caller's own top list (the nightly's, from the day's dump), and fails without one", async () => {
    fakeWikimedia(false);
    const day = new Date('2026-12-02T00:00:00Z');
    const { edition } = await buildEdition(day, 'test', () => TOP.map(([article, views]) => ({ article, views })));
    expect(edition.top.n).toBe('Warren Buffett');
    expect(edition.pulse.map((p) => p.n).join(', ')).not.toMatch(/Main Page|XNXX|Deaths in|Search|Shooting|Some Performer/);
    await expect(buildEdition(day, 'test')).rejects.toThrow();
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
    for (const o of ['Q4110598', 'Q94791573', 'Q57414145', 'Q55155641']) expect([o, classify(e(['Q5'], [o])).cat]).toEqual([o, 'creator']); // vlogger, TikToker, online streamer, VTuber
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
