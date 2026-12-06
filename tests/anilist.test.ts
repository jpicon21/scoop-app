// AniList for What's Hot's anime and manga: matching what's trending to the game's answers, and the raise (scripts/anilist.ts).
import { describe, expect, it } from 'vitest';
import { MAX_BOOST, baseTitle, fetchTrending, linksQuery, matchTrends, mediaKey, parseMedia, type Media } from '../scripts/anilist';
import { REACH as BOOSTED, parseLinks } from '../scripts/trends';

const m = (id: number, type: Media['type'], trending: number, ...titles: string[]): Media => ({ id, type, trending, titles });
const wd = (k: string, id: number, i: string, up?: string) => ({ k: { value: k }, id: { value: String(id) }, i: { value: `http://www.wikidata.org/entity/${i}` }, ...(up ? { up: { value: `http://www.wikidata.org/entity/${up}` } } : {}) });

describe('titles', () => {
  it('drops the season from a title, and leaves a plain one alone', () => {
    expect(baseTitle('Black Clover Season 2')).toBe('Black Clover');
    expect(baseTitle('Black Clover 2nd Season')).toBe('Black Clover');
    expect(baseTitle('Attack on Titan Final Season Part 2')).toBe('Attack on Titan');
    expect(baseTitle('Shingeki no Kyojin: The Final Season Part 2')).toBe('Shingeki no Kyojin');
    expect(baseTitle('The Iceblade Sorcerer Shall Rule the World II')).toBe('The Iceblade Sorcerer Shall Rule the World');
    expect(baseTitle('Chitose Is in the Ramune Bottle 2nd Cour')).toBe('Chitose Is in the Ramune Bottle');
    expect(baseTitle('Hunter x Hunter (2011)')).toBe('Hunter x Hunter');
    expect(baseTitle('Ranma1/2 (2024) Season 3')).toBe('Ranma1/2');
    expect(baseTitle('Kaiju No. 8')).toBe('Kaiju No. 8');
    expect(baseTitle('Mob Psycho 100')).toBe('Mob Psycho 100');
    expect(baseTitle('Naruto: Shippuden')).toBe('Naruto: Shippuden');
    expect(baseTitle('Season 2')).toBe('Season 2'); // never down to nothing
  });
});

describe('reading AniList and Wikidata', () => {
  it('reads a page of media, English title first, skipping what has no title', () => {
    const { media, more } = parseMedia({ data: { Page: { pageInfo: { hasNextPage: true }, media: [
      { id: 1, type: 'ANIME', trending: 50, title: { romaji: 'Sousou no Frieren', english: 'Frieren: Beyond Journey’s End' } },
      { id: 2, type: 'MANGA', trending: -3, title: { romaji: 'Gachiakuta', english: 'Gachiakuta' } },
      { id: 3, type: 'ANIME', trending: 9, title: { romaji: null, english: null } },
    ] } } });
    expect(more).toBe(true);
    expect(media).toEqual([m(1, 'ANIME', 50, 'Frieren: Beyond Journey’s End', 'Sousou no Frieren'), m(2, 'MANGA', 0, 'Gachiakuta')]);
    expect(parseMedia({ errors: [{ message: 'nope' }] })).toEqual({ media: [], more: false });
  });

  it("asks Wikidata for the items with these ids, and reads a media's own item before the series it is part of", () => {
    const q = linksQuery([m(7, 'ANIME', 1, 'A'), m(8, 'MANGA', 1, 'B'), m(9, 'ANIME', 1, 'C')].map(mediaKey));
    expect(q).toContain('VALUES ?id { "7" "9" } ?i wdt:P8729 ?id');
    expect(q).toContain('VALUES ?id { "8" } ?i wdt:P8731 ?id');
    const links = parseLinks([wd('a', 7, 'Q10', 'Q1'), wd('a', 7, 'Q10', 'Q2'), wd('m', 8, 'Q1'), { k: { value: 'a' } } as never, { id: { value: '5' } } as never]);
    expect(links.get(mediaKey(m(7, 'ANIME', 1, 'A')))).toEqual(['Q10', 'Q1', 'Q2']);
    expect(links.get('m8')).toEqual(['Q1']);
    expect(links.size).toBe(2);
  });

  it('fetches every page of anime then manga, with no contact details, and gives up when AniList is down', async () => {
    const calls: { type: string; page: number; ua: string }[] = [];
    const ok = (async (_url: unknown, init: RequestInit) => {
      const { variables: v } = JSON.parse(String(init.body));
      calls.push({ type: v.type, page: v.page, ua: (init.headers as Record<string, string>)['User-Agent'] });
      return new Response(JSON.stringify({ data: { Page: { pageInfo: { hasNextPage: v.page < 2 }, media: [{ id: calls.length, type: v.type, trending: 5, title: { romaji: `T${calls.length}` } }] } } }));
    }) as typeof fetch;
    const media = await fetchTrending(ok, 0);
    expect(calls.map((c) => `${c.type}${c.page}`)).toEqual(['ANIME1', 'ANIME2', 'MANGA1', 'MANGA2']);
    expect(media.map((x) => x.type)).toEqual(['ANIME', 'ANIME', 'MANGA', 'MANGA']);
    expect(calls.every((c) => !c.ua.includes('@') && !/https?:/.test(c.ua))).toBe(true);
    await expect(fetchTrending((async () => new Response('no', { status: 403 })) as typeof fetch, 0)).rejects.toThrow('AniList 403');
  });
});

describe('the raise', () => {
  const answers = [
    { q: 'Q1', names: ['Black Clover'] },
    { q: 'Q2', names: ['One Piece', 'Wan Pīsu'] },
    { q: 'Q3', names: ['Frieren', "Frieren: Beyond Journey's End"] },
    { q: 'Q4', names: ['Your Name'] },
    { q: 'Q5', names: ['Fate'] }, { q: 'Q6', names: ['Fate'] },
  ];

  it('adds up an answer\'s seasons and manga, by Wikidata id (its own item, or the series it is part of) or by title', () => {
    const media = [
      m(10, 'ANIME', 700, 'Black Clover Season 2', 'Black Clover 2nd Season'), // no Wikidata item: by title, season dropped
      m(11, 'ANIME', 100, 'Black Clover'),                                     // its season's item is part of Q1
      m(12, 'MANGA', 50, 'Black Clover'),
      m(20, 'ANIME', 190, 'ONE PIECE'),
      m(30, 'ANIME', 40, 'Frieren: Beyond Journey’s End', 'Sousou no Frieren'),
      m(40, 'ANIME', 30, 'Something Nobody Wrote About'),
      m(50, 'ANIME', 20, 'Fate'), // two answers go by it: no guess
    ];
    const links = parseLinks([wd('a', 11, 'Q900', 'Q1'), wd('m', 12, 'Q1'), wd('a', 20, 'Q2'), wd('a', 30, 'Q3')]);
    const t = matchTrends(media, links, answers);
    expect([...t.keys()].sort()).toEqual(['Q1', 'Q2', 'Q3']);
    expect(t.get('Q1')!.trending).toBe(850);
    expect(t.get('Q1')!.boost).toBe(MAX_BOOST);
    expect(t.get('Q2')!.boost).toBeCloseTo(1 + (MAX_BOOST - 1) * (1 - 1 / BOOSTED), 3);
    expect(t.get('Q3')!.boost).toBeLessThan(t.get('Q2')!.boost);
    // AniList's titles become accepted spellings only for media matched by id
    expect(t.get('Q1')!.names).toEqual(['Black Clover']);
    expect(t.get('Q3')!.names).toEqual(['Frieren: Beyond Journey’s End', 'Sousou no Frieren']);
  });

  it('raises the top trending answer most, evenly down to nothing, and never lowers a score', () => {
    const many = Array.from({ length: BOOSTED + 20 }, (_, i) => ({ q: `Q${i}`, names: [`Show ${i}x`] }));
    const media = many.map((a, i) => m(i, 'ANIME', 1000 - i, a.names[0]));
    const t = matchTrends(media, new Map(), many);
    expect(t.get('Q0')!.boost).toBe(MAX_BOOST);
    expect(t.get('Q50')!.boost).toBe(1.5);
    expect(t.get(`Q${BOOSTED}`)!.boost).toBe(1);
    expect(t.get(`Q${BOOSTED + 19}`)!.boost).toBe(1);
    expect(Math.min(...[...t.values()].map((x) => x.boost))).toBe(1);
    // nothing trending: nothing raised
    expect(matchTrends([m(1, 'ANIME', 0, 'Show 0x')], new Map(), many).get('Q0')!.boost).toBe(1);
  });
});
