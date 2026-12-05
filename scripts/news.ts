// What the news covered, for What's Hot's "in the news" questions: GDELT's Global Knowledge Graph
// (https://www.gdeltproject.org, free for any use with a citation). Every 15 minutes it publishes the people and
// organizations named in that quarter hour's English-language news articles worldwide. The nightly job counts, over
// the day, how many articles named each one, and matches the names to the day's Wikipedia items (`matchNews`), so a
// question like "Name a politician in the news" ranks answers by how many stories named them.
import { inflateRawSync } from 'node:zlib';

const GDELT = 'https://data.gdeltproject.org/gdeltv2';

/** The day's 96 files (UTC): each covers the 15 minutes up to its time, so 00:15 through the next day's 00:00. */
export function gkgUrls(date: string): string[] {
  const start = Date.parse(`${date}T00:00:00Z`);
  return Array.from({ length: 96 }, (_, i) => {
    const t = new Date(start + (i + 1) * 15 * 60e3).toISOString();
    return `${GDELT}/${t.slice(0, 19).replace(/\D/g, '')}.gkg.csv.zip`;
  });
}

/** The one file in a GDELT zip (a single deflated entry). */
export function unzipOne(zip: Buffer): string {
  if (zip.readUInt32LE(0) !== 0x04034b50) throw new Error('not a zip');
  const start = 30 + zip.readUInt16LE(26) + zip.readUInt16LE(28), size = zip.readUInt32LE(18);
  const data = zip.subarray(start, size ? start + size : undefined);
  return (zip.readUInt16LE(8) === 0 ? data : inflateRawSync(data)).toString('utf8');
}

export interface NewsCounts {
  /** Articles naming each person / organization, by name as GDELT writes it. */
  persons: Map<string, number>;
  orgs: Map<string, number>;
  articles: number;
}
export const emptyNews = (): NewsCounts => ({ persons: new Map(), orgs: new Map(), articles: 0 });

// GKG 2.0 columns (tab-separated, one article a row).
const URL_COL = 4, PERSONS_COL = 12, ORGS_COL = 14;

/**
 * Adds one GKG file's articles to `into`: each person and organization once per article (V2Persons and
 * V2Organizations are "Name,offset;Name,offset"). An article already counted (`seen`, by URL) isn't counted again.
 */
export function countGkg(text: string, into: NewsCounts, seen: Set<string>) {
  for (const line of text.split('\n')) {
    const f = line.split('\t');
    if (f.length <= ORGS_COL || !f[URL_COL] || seen.has(f[URL_COL])) continue;
    seen.add(f[URL_COL]);
    into.articles++;
    for (const [col, map] of [[PERSONS_COL, into.persons], [ORGS_COL, into.orgs]] as const) {
      const names = new Set(f[col].split(';').map((x) => x.slice(0, x.lastIndexOf(',')).trim()).filter(Boolean));
      for (const n of names) map.set(n, (map.get(n) ?? 0) + 1);
    }
  }
}

/** A day's news counts, fetched file by file (about 4 MB each, 400 MB a day); missing files are skipped. */
export async function fetchNews(date: string, fetchZip: (url: string) => Promise<Buffer | null>, log: (...a: unknown[]) => void): Promise<NewsCounts & { files: number }> {
  const out = emptyNews(), seen = new Set<string>(), urls = gkgUrls(date);
  let files = 0, next = 0;
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (next < urls.length) {
      const url = urls[next++];
      const zip = await fetchZip(url);
      if (!zip) continue;
      try { countGkg(unzipOne(zip), out, seen); files++; } catch (e) { log(`  news: ${url}: ${String(e)}`); }
      if (files && files % 24 === 0) log(`  news files ${files}/${urls.length}`);
    }
  }));
  return { ...out, files };
}

/** An item that can be named in the news: its names (label, aliases) and how much it was read that day. */
export interface NewsItem { q: string; names: string[]; v: number; person: boolean }

/**
 * Articles per item: each news name matched to the item with that label or alias (the most-read one when several
 * share it). People only match on names of 2+ words, so a lone "Jordan" or "Trump" doesn't land on the wrong person;
 * an item named in several ways keeps its highest count (one article often says both "Donald Trump" and "Donald J.
 * Trump").
 */
/**
 * A name as a match key: like the answer matcher's norm, but word breaks kept, so the news' "White House" isn't the
 * band Whitehouse.
 */
export const newsKey = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
    .replace(/\(.*?\)/g, '').replace(/^the\s+/, '').replace(/[^a-z0-9]+/g, ' ').trim();

export function matchNews(news: NewsCounts, items: NewsItem[]): Map<string, number> {
  const index = { person: new Map<string, NewsItem>(), org: new Map<string, NewsItem>() };
  for (const it of items) {
    for (const name of it.names) {
      if (it.person && !/\S\s+\S/.test(name.trim())) continue;
      const k = newsKey(name), map = it.person ? index.person : index.org;
      if (k.replace(/ /g, '').length < 3) continue;
      const had = map.get(k);
      if (!had || had.v < it.v) map.set(k, it);
    }
  }
  const out = new Map<string, number>();
  for (const [names, map] of [[news.persons, index.person], [news.orgs, index.org]] as const) {
    for (const [name, n] of names) {
      const it = map.get(newsKey(name));
      if (it) out.set(it.q, Math.max(out.get(it.q) ?? 0, n));
    }
  }
  return out;
}
