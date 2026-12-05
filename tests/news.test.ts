// In-the-news counts from GDELT (scripts/news.ts): the day's files, counting articles, and matching names to items.
import { describe, expect, it } from 'vitest';
import { deflateRawSync } from 'node:zlib';
import { countGkg, emptyNews, gkgUrls, matchNews, unzipOne, type NewsItem } from '../scripts/news';

/** A GKG row: 27 tab-separated columns, URL in 4, V2Persons in 12, V2Organizations in 14. */
const row = (url: string, persons: string[], orgs: string[] = []) => {
  const f = Array(27).fill('');
  f[4] = url;
  f[12] = persons.map((p, i) => `${p},${i * 10}`).join(';');
  f[14] = orgs.map((o, i) => `${o},${i * 7}`).join(';');
  return f.join('\t');
};

describe('GDELT news', () => {
  it('reads the 96 quarter hours of a UTC day', () => {
    const u = gkgUrls('2026-12-03');
    expect(u.length).toBe(96);
    expect(u[0]).toBe('https://data.gdeltproject.org/gdeltv2/20261203001500.gkg.csv.zip');
    expect(u[95]).toBe('https://data.gdeltproject.org/gdeltv2/20261204000000.gkg.csv.zip');
  });
  it('unzips a single-file zip', () => {
    const text = 'hello\tworld\n', name = Buffer.from('x.gkg.csv'), data = deflateRawSync(Buffer.from(text));
    const head = Buffer.alloc(30);
    head.writeUInt32LE(0x04034b50, 0); head.writeUInt16LE(8, 8); head.writeUInt32LE(data.length, 18); head.writeUInt16LE(name.length, 26);
    expect(unzipOne(Buffer.concat([head, name, data, Buffer.from('central directory...')]))).toBe(text);
  });
  it('counts each name once per article, and each article once', () => {
    const n = emptyNews(), seen = new Set<string>();
    countGkg([row('a', ['Donald Trump', 'Taylor Swift', 'Donald Trump'], ['Nvidia']), row('b', ['Donald Trump'])].join('\n'), n, seen);
    countGkg(row('b', ['Donald Trump']), n, seen); // the same article again, in a later file
    expect(n.articles).toBe(2);
    expect(n.persons.get('Donald Trump')).toBe(2);
    expect(n.persons.get('Taylor Swift')).toBe(1);
    expect(n.orgs.get('Nvidia')).toBe(1);
  });
  it('matches names to items: full names for people, the most-read item on a shared name', () => {
    const n = emptyNews();
    countGkg([
      row('1', ['Donald Trump', 'Donald J. Trump', 'Michael Jordan'], ['Nvidia']),
      row('2', ['Donald Trump', 'Michael Jordan']),
      row('3', ['Jordan']),
    ].join('\n'), n, new Set());
    const items: NewsItem[] = [
      { q: 'Q22686', names: ['Donald Trump', 'Donald J. Trump', 'Trump'], v: 900_000, person: true },
      { q: 'Q41421', names: ['Michael Jordan', 'Jordan'], v: 50_000, person: true },
      { q: 'Q27069141', names: ['Michael Jordan'], v: 2_000, person: true }, // a less-read namesake
      { q: 'Q182477', names: ['Nvidia', 'NVIDIA Corporation'], v: 80_000, person: false },
    ];
    const m = matchNews(n, items);
    expect(m.get('Q22686')).toBe(2); // two articles, not three for its two names in article 1
    expect(m.get('Q41421')).toBe(2); // the famous one; "Jordan" alone matches nobody
    expect(m.has('Q27069141')).toBe(false);
    expect(m.get('Q182477')).toBe(1);
  });
  it('keeps word breaks: the White House is not the band Whitehouse', () => {
    const n = emptyNews();
    countGkg(row('1', [], ['White House', 'Coca-Cola', 'Nestlé']), n, new Set());
    const m = matchNews(n, [
      { q: 'Q1338493', names: ['Whitehouse'], v: 5_000, person: false },
      { q: 'Q2813', names: ['Coca Cola'], v: 40_000, person: false },
      { q: 'Q160746', names: ['Nestle'], v: 20_000, person: false },
    ]);
    expect(m.has('Q1338493')).toBe(false);
    expect(m.get('Q2813')).toBe(1); // punctuation and accents still don't matter
    expect(m.get('Q160746')).toBe(1);
  });
});
