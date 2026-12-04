// What people are searching for and posting about, for the nightly job: Google Trends' "Trending now" (US searches
// surging over the past day, each with news headlines) and Bluesky's trending topics. Spike Watch leans toward
// stories trending on Google, and Claude's hints can say why a story is in the news. The fetching is in nightly.ts;
// these are the pure parts (parsing and matching), kept here so they can be tested.

/** A search trending on Google: the search as typed, roughly how many searched it, and news headlines about it. */
export interface SearchTrend { q: string; traffic: number; news: string[] }

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decode = (s: string) => s
  .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, '$1')
  .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (m, e: string) =>
    e[0] === '#' ? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : Number(e.slice(1))) : ENTITIES[e.toLowerCase()] ?? m)
  .trim();
const tag = (xml: string, name: string) => [...xml.matchAll(new RegExp(`<${name}>([\\s\\S]*?)</${name}>`, 'g'))].map((m) => decode(m[1]));

/** "200+" → 200, "2K+" → 2000, "1M+" → 1000000. */
export function trafficOf(s: string): number {
  const m = /([\d.,]+)\s*([KM]?)/i.exec(s);
  if (!m) return 0;
  return Math.round(Number(m[1].replace(/,/g, '')) * (m[2].toUpperCase() === 'M' ? 1e6 : m[2].toUpperCase() === 'K' ? 1e3 : 1));
}

/** The searches in Google Trends' RSS feed, most searched first. */
export function parseTrendsRss(xml: string): SearchTrend[] {
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)]
    .map(([, item]) => ({ q: tag(item, 'title')[0] ?? '', traffic: trafficOf(tag(item, 'ht:approx_traffic')[0] ?? ''), news: tag(item, 'ht:news_item_title').filter(Boolean) }))
    .filter((t) => t.q)
    .sort((a, b) => b.traffic - a.traffic);
}

/** The words of a search, title or name: lower case, no accents, no "(disambiguation)", digits kept. */
export const words = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/\(.*?\)/g, ' ')
  .split(/[^a-z0-9]+/).filter((w) => w.length >= 2 || /\d/.test(w));

/**
 * Whether a search and a Wikipedia title are about the same thing: every word of one is in the other ("palworld 1.1
 * update" and Palworld; "beyond the spider verse" and Spider-Man: Beyond the Spider-Verse), so a loose search result
 * ("bills vs rams" finding a season article) doesn't count.
 */
export function sameTopic(search: string, title: string): boolean {
  const a = new Set(words(search)), b = new Set(words(title.replace(/_/g, ' ')));
  if (!a.size || !b.size) return false;
  const [small, big] = a.size <= b.size ? [a, b] : [b, a];
  return [...small].join('').length >= 4 && [...small].every((w) => big.has(w));
}

/**
 * Headlines saying why a story is in the news, for its hints: the news Google lists with its search (by article
 * title), then Bluesky trends that name it (every word of its name in the trend). At most 4.
 */
export function headlinesFor(name: string, title: string, google: Map<string, SearchTrend>, bluesky: string[]): string[] {
  const nameWords = words(name);
  const named = nameWords.join('').length >= 5 ? bluesky.filter((t) => { const w = new Set(words(t)); return nameWords.every((x) => w.has(x)); }) : [];
  return [...new Set([...(google.get(title)?.news ?? []).slice(0, 3), ...named])].map((h) => h.slice(0, 200)).slice(0, 4);
}
