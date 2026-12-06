// AniList, a second opinion for What's Hot's "Name an anime or manga". Wikipedia views stay the score; a series
// that is also trending on AniList (what anime and manga fans are watching and reading right now) has its score
// raised, up to double for the one trending most. Nothing is replaced: a series AniList doesn't know keeps its
// views, and a night AniList can't be reached is a night ranked by views alone.
//
// AniList lists every season and the manga apart ("Jujutsu Kaisen", "Jujutsu Kaisen Season 2", the manga); the game
// asks for the series. So each one is matched to the game's answer: by Wikidata's AniList IDs (P8729 anime, P8731
// manga; a season's or adaptation's item counts for the series it is part of or based on), else by title with the
// season dropped. An answer's trend is the sum over everything matched to it.
//
// AniList's API is free for projects earning under its commercial limit (see the README's "Sources").
import { matchEntries, type Entry, type Trend } from './trends';

export interface Media { id: number; type: 'ANIME' | 'MANGA'; titles: string[]; trending: number }

const API = 'https://graphql.anilist.co';
/** Trending titles read per night: anime, then manga. */
export const TOP = { ANIME: 300, MANGA: 200 } as const;
const PER_PAGE = 50;
/** The most a score is raised (the answer trending most). */
export const MAX_BOOST = 2;
/** AniList allows 30 requests a minute. */
const GAP_MS = 2500;

const QUERY = `query ($page: Int, $perPage: Int, $type: MediaType) {
  Page(page: $page, perPage: $perPage) {
    pageInfo { hasNextPage }
    media(type: $type, sort: TRENDING_DESC, isAdult: false) { id type trending title { romaji english } }
  }
}`;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** One page of a GraphQL answer into media (titles: English first, then romaji). */
export function parseMedia(json: any): { media: Media[]; more: boolean } {
  const page = json?.data?.Page;
  const media: Media[] = [];
  for (const m of page?.media ?? []) {
    const titles = [...new Set([m?.title?.english, m?.title?.romaji].filter((t): t is string => typeof t === 'string' && !!t.trim()))];
    if (typeof m?.id === 'number' && (m.type === 'ANIME' || m.type === 'MANGA') && titles.length) media.push({ id: m.id, type: m.type, titles, trending: Math.max(0, Number(m.trending) || 0) });
  }
  return { media, more: !!page?.pageInfo?.hasNextPage };
}

/**
 * What's trending on AniList now: the top anime and manga. Throws if AniList can't be reached (the caller then ranks
 * by views alone). Plain User-Agent: no contact details go to AniList.
 */
export async function fetchTrending(doFetch: typeof fetch = fetch, gap = GAP_MS): Promise<Media[]> {
  const out: Media[] = [];
  for (const type of ['ANIME', 'MANGA'] as const) {
    for (let page = 1; page <= Math.ceil(TOP[type] / PER_PAGE); page++) {
      let json: any;
      for (let i = 0; ; i++) {
        const r = await doFetch(API, {
          method: 'POST', signal: AbortSignal.timeout(30_000),
          headers: { 'content-type': 'application/json', accept: 'application/json', 'User-Agent': 'ScoopGame/0.2 (daily trivia game) nightly-build node' },
          body: JSON.stringify({ query: QUERY, variables: { page, perPage: PER_PAGE, type } }),
        }).catch((e) => e as Error);
        if (r instanceof Response && r.ok) { json = await r.json(); break; }
        const status = r instanceof Response ? r.status : 0;
        if (i >= 3 || (status && status !== 429 && status < 500)) throw new Error(`AniList ${status || (r as Error).message}`);
        await sleep(Math.min(70, Number(r instanceof Response && r.headers.get('retry-after')) || 5 * 2 ** i) * 1000);
      }
      const { media, more } = parseMedia(json);
      out.push(...media);
      if (!more) break;
      await sleep(gap);
    }
  }
  return out;
}

/** "Jujutsu Kaisen Season 2", "Mob Psycho 100 III", "Bleach: ... Part 2 - The Conflict" → the series' title. */
export function baseTitle(t: string): string {
  let s = t.trim();
  for (let prev = ''; prev !== s; ) {
    prev = s;
    s = s
      .replace(/\s*[:\-–—]?\s*\(?\b(the\s+)?(final|\d+(st|nd|rd|th)|first|second|third|fourth|fifth|sixth)\s+(season|cour|part)\b\)?.*$/i, '')
      .replace(/\s*[:\-–—]?\s*\(?\b(season|cour|part)\s+(\d+|[ivx]+|one|two|three|four|five|six)\b\)?.*$/i, '')
      .replace(/\s+(II|III|IV)$/, '') // a bare number stays: "Kaiju No. 8" is the title
      .replace(/\s*\((TV|ONA|OVA|\d{4})\)$/i, '')
      .trim();
  }
  return s || t.trim();
}

/** A media's key in the links: its kind and AniList id. */
export const mediaKey = (m: Pick<Media, 'id' | 'type'>) => `${m.type === 'ANIME' ? 'a' : 'm'}${m.id}`;

/** The SPARQL for Wikidata's items with these AniList ids (media keys), each with the series it is part of or based on. */
export function linksQuery(keys: string[]): string {
  const vals = (k: string) => keys.filter((x) => x[0] === k && /^\d+$/.test(x.slice(1))).map((x) => `"${x.slice(1)}"`).join(' ');
  return `SELECT ?k ?id ?i ?up WHERE {
  { VALUES ?id { ${vals('a')} } ?i wdt:P8729 ?id . BIND("a" AS ?k) }
  UNION
  { VALUES ?id { ${vals('m')} } ?i wdt:P8731 ?id . BIND("m" AS ?k) }
  OPTIONAL { ?i wdt:P179|wdt:P144 ?up }
}`;
}

/** Media as a source's entries: matched by either title, with or without its season; the series' titles are its spellings. */
export const mediaEntries = (media: Media[]): Entry[] => media.map((m) => ({ key: mediaKey(m), titles: m.titles.flatMap((t) => [t, baseTitle(t)]), names: m.titles.map(baseTitle), weight: m.trending }));

/**
 * Matches what's trending to the game's answers (`items`: each anime answer's item and the names it goes by) and
 * works out each one's raise (scripts/trends.ts), on the trend summed over its seasons and manga. AniList's titles
 * for an answer, season dropped, become accepted spellings.
 */
export function matchTrends(media: Media[], links: Map<string, string[]>, items: { q: string; names: string[] }[]): Map<string, Trend> {
  return matchEntries(mediaEntries(media), links, items, { max: MAX_BOOST, byTitle: true });
}
