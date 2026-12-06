// Second sources for What's Hot: reading each one, and the shared matching and raise (scripts/sources.ts, scripts/trends.ts).
import { describe, expect, it } from 'vitest';
import { SOURCES, appleEntries, listenBrainzAlbums, listenBrainzArtists, openLibraryEntries, steamEntries } from '../scripts/sources';
import { REACH, idsQuery, matchEntries, mergeTrends, parseLinks } from '../scripts/trends';

const link = (id: string, i: string) => ({ id: { value: id }, i: { value: `http://www.wikidata.org/entity/${i}` } });

describe('reading the sources', () => {
  it('reads Steam, Open Library and ListenBrainz, skipping what has no usable id or name', () => {
    expect(steamEntries({ response: { ranks: [{ rank: 1, appid: 730, peak_in_game: 1200000 }, { rank: 2, appid: 'x' }, { rank: 3, appid: 570 }] } }))
      .toEqual([{ key: '730', titles: [], weight: 1200000 }, { key: '570', titles: [], weight: 0 }]);
    // Open Library gives an order, not a count: the first weighs most
    expect(openLibraryEntries({ works: [{ key: '/works/OL1W', title: 'Atomic Habits' }, { key: '/authors/OL2A', title: 'No' }, { key: '/works/OL3W', title: ' Dune ' }] }))
      .toEqual([{ key: 'OL1W', titles: ['Atomic Habits'], weight: 2 }, { key: 'OL3W', titles: ['Dune'], weight: 1 }]);
    expect(listenBrainzArtists({ payload: { artists: [{ artist_mbid: 'abc-1', artist_name: 'BTS', listen_count: 9 }, { artist_mbid: null, artist_name: 'RM, Youjeen', listen_count: 4 }, { artist_name: '' }] } }))
      .toEqual([{ key: 'abc-1', titles: ['BTS'], weight: 9 }, { key: 'no id: RM, Youjeen', titles: ['RM, Youjeen'], weight: 4 }]);
    expect(listenBrainzAlbums({ payload: { release_groups: [{ release_group_mbid: 'rg-1', release_group_name: 'Golden', listen_count: 7 }, { release_group_name: 'Indigo', listen_count: 5 }] } }))
      .toEqual([{ key: 'rg-1', titles: [], weight: 7 }]);
    expect(appleEntries({ feed: { results: [{ id: '1', name: 'MSG (feat. SZA)', artistName: 'Don Toliver & SZA' }, { id: '2', name: 'Golden', artistName: 'HUNTR/X, EJAE' }, { name: 'no id' }] } }))
      .toEqual([{ key: '1', titles: ['MSG (feat. SZA)'], by: 'Don Toliver', weight: 2 }, { key: '2', titles: ['Golden'], by: 'HUNTR/X', weight: 1 }]);
    for (const read of [appleEntries, steamEntries, openLibraryEntries, listenBrainzArtists, listenBrainzAlbums]) expect(read({})).toEqual([]);
  });

  it('asks Wikidata only for well-formed ids', () => {
    expect(idsQuery('P434', ['abc-1', 'no id: RM, Youjeen', 'x" } DROP'])).toBe('SELECT ?id ?i WHERE { VALUES ?id { "abc-1" } ?i wdt:P434 ?id }');
    expect(parseLinks([link('730', 'Q1'), link('730', 'Q2'), link('570', 'Q3')])).toEqual(new Map([['730', ['Q1', 'Q2']], ['570', ['Q3']]]));
  });

  it('every source raises, never lowers, sends no contact details, and fails loudly when it is down', async () => {
    expect(SOURCES.map((s) => s.cats.join('+'))).toEqual(['anime', 'game', 'book', 'music+band', 'album', 'album', 'song']);
    for (const s of SOURCES) expect(s.max).toBeGreaterThan(1);
    const seen: string[] = [];
    const down = (async (url: unknown, init: RequestInit) => { seen.push(`${url} ${JSON.stringify(init.headers)}`); return new Response('no', { status: 404 }); }) as typeof fetch;
    for (const s of SOURCES) await expect(s.fetch(down)).rejects.toThrow();
    expect(seen.length).toBe(SOURCES.length);
    expect(seen.every((x) => !/@|mailto|CONTACT/.test(x.replace(/^\S+ /, '')))).toBe(true);
    // ListenBrainz answers 204 when a week isn't counted yet: that's no data, not an empty chart
    await expect(SOURCES[3].fetch((async () => new Response(null, { status: 204 })) as typeof fetch)).rejects.toThrow('204');
  });
});

describe('matching and the raise', () => {
  const answers = [{ q: 'Q1', names: ['Counter-Strike 2', 'CS2'] }, { q: 'Q2', names: ['Dota 2'] }, { q: 'Q3', names: ['Golden'] }, { q: 'Q4', names: ['Golden'] }];

  it('matches by id; by title only when the source allows it and one answer goes by it', () => {
    const entries = [{ key: '730', titles: [], weight: 50 }, { key: '0', titles: ['Dota 2'], weight: 90 }, { key: '1', titles: ['Golden'], weight: 99 }, { key: '9', titles: ['Unknown'], weight: 5 }];
    const links = parseLinks([link('730', 'Q900'), link('730', 'Q1')]); // the first item isn't an answer: the next is
    const strict = matchEntries(entries, links, answers, { max: 2, byTitle: false });
    expect([...strict.keys()]).toEqual(['Q1']);
    expect(strict.get('Q1')).toEqual({ boost: 2, trending: 50, names: [] });
    const loose = matchEntries(entries, links, answers, { max: 1.3, byTitle: true });
    expect([...loose.keys()].sort()).toEqual(['Q1', 'Q2']); // "Golden" is two answers: no guess
    expect(loose.get('Q2')!.boost).toBe(1.3);
    expect(loose.get('Q1')!.boost).toBeCloseTo(1 + 0.3 * (1 - 1 / REACH), 3);
  });

  it("tells same-titled songs apart by the artist an article's title names, and passes on someone else's song", () => {
    const songs = [
      { q: 'Q1', names: ['Golden', 'Golden (Harry Styles song)'] },
      { q: 'Q2', names: ['Golden', 'Golden (Huntr/x song)'] },
      { q: 'Q3', names: ['Vogue', 'Vogue (Madonna song)'] },
      { q: 'Q4', names: ['Jingle Bell Rock'] },
    ];
    const e = (title: string, by: string, weight: number) => ({ key: title + by, titles: [title], by, weight });
    const t = matchEntries([e('Golden', 'HUNTR/X', 9), e('VOGUE (feat. FKA twigs)', 'Don Toliver', 8), e('Jingle Bell Rock', 'Bobby Helms', 7), e('Golden', 'Somebody Else', 6)], new Map(), songs, { max: 2, byTitle: true });
    expect([...t.keys()].sort()).toEqual(['Q2', 'Q4']); // Madonna's Vogue isn't Don Toliver's
    expect(t.get('Q2')!.boost).toBe(2);
  });

  it('two sources for one category: an answer keeps the larger raise', () => {
    const a = new Map([['Q1', { boost: 1.3, trending: 5, names: ['A'] }], ['Q2', { boost: 1.2, trending: 1, names: [] }]]);
    const b = new Map([['Q1', { boost: 1.9, trending: 2, names: ['B'] }], ['Q3', { boost: 2, trending: 9, names: [] }]]);
    const m = mergeTrends(a, b);
    expect(m.get('Q1')).toEqual({ boost: 1.9, trending: 7, names: ['A', 'B'] });
    expect(m.get('Q2')!.boost).toBe(1.2);
    expect(m.get('Q3')!.boost).toBe(2);
    expect(mergeTrends(undefined, b)).toBe(b);
  });
});
