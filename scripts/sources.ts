// The sources that raise What's Hot's lists (scripts/trends.ts explains the rule: views are the score, a source
// only raises). One per category, each free, without a key, and asked a handful of times a night:
//   anime and manga   AniList: what's trending there                        (scripts/anilist.ts)
//   video games       Steam: the 100 games with the most people playing
//   books             Open Library: the day's 100 most-read and most-wanted books
//   music, bands      ListenBrainz: the week's 100 most-listened artists
//   albums            ListenBrainz: the week's 100 most-listened albums; Apple Music: the 100 most played (US)
//   songs             Apple Music: the 100 most played (US)
// Requests carry a plain User-Agent: no contact details go to any of them.
import { fetchTrending, linksQuery, MAX_BOOST, mediaEntries } from './anilist';
import { idsQuery, type Entry } from './trends';

export interface Source {
  name: string;
  /** The categories whose lists it raises (their answers are what it's matched to). */
  cats: string[];
  /** The most it raises a score. Less for a source whose crowd is narrower than the game's players. */
  max: number;
  /** Also match by title, for sources whose titles are distinctive. */
  byTitle: boolean;
  /** What's trending there now. Throws if it can't be reached. */
  fetch: (doFetch?: typeof fetch) => Promise<Entry[]>;
  /** The SPARQL that finds Wikidata's items for those entries. */
  query: (entries: Entry[]) => string;
}

const UA = 'ScoopGame/0.2 (daily trivia game) nightly-build node';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** A JSON GET, tried three times. A 204 (ListenBrainz: not counted yet) is a failure too. */
async function getJson(url: string, doFetch: typeof fetch): Promise<any> {
  for (let i = 0; ; i++) {
    const r = await doFetch(url, { signal: AbortSignal.timeout(45_000), headers: { accept: 'application/json', 'User-Agent': UA } }).catch((e) => e as Error);
    if (r instanceof Response && r.status === 200) return r.json();
    const status = r instanceof Response ? r.status : 0;
    if (i >= 2 || (status && status !== 429 && status < 500)) throw new Error(`${status || (r as Error).message} ${new URL(url).host}`);
    await sleep(5000 * 2 ** i);
  }
}

const num = (x: unknown) => Math.max(0, Number(x) || 0);
const str = (x: unknown) => (typeof x === 'string' ? x.trim() : '');

/** Steam's most played games: [{ appid, peak_in_game }] → entries keyed by app id (Wikidata's P1733). */
export function steamEntries(json: any): Entry[] {
  return (json?.response?.ranks ?? []).filter((x: any) => Number.isInteger(x?.appid)).map((x: any) => ({ key: String(x.appid), titles: [], weight: num(x.peak_in_game) }));
}
/** Open Library's trending works, in order → entries keyed by work id (P648), weighted by place. */
export function openLibraryEntries(json: any): Entry[] {
  const works: any[] = (json?.works ?? []).filter((w: any) => /^\/works\/OL\d+W$/.test(str(w?.key)) && str(w?.title));
  return works.map((w, i) => ({ key: w.key.slice('/works/'.length), titles: [str(w.title)], weight: works.length - i }));
}
/** ListenBrainz's most-listened artists → entries keyed by MusicBrainz artist id (P434). */
export function listenBrainzArtists(json: any): Entry[] {
  return (json?.payload?.artists ?? []).filter((x: any) => str(x?.artist_name)).map((x: any) => ({ key: str(x.artist_mbid) || `no id: ${str(x.artist_name)}`, titles: [str(x.artist_name)], weight: num(x.listen_count) }));
}
/** ListenBrainz's most-listened albums → entries keyed by MusicBrainz release group id (P436). */
export function listenBrainzAlbums(json: any): Entry[] {
  return (json?.payload?.release_groups ?? []).filter((x: any) => str(x?.release_group_mbid)).map((x: any) => ({ key: str(x.release_group_mbid), titles: [], weight: num(x.listen_count) }));
}

/**
 * Apple Music's most played (its public chart feed), in order → entries keyed by Apple's id (songs P10110, albums
 * P2281; few items have one, so most match by title and artist), weighted by place.
 */
export function appleEntries(json: any): Entry[] {
  const rows: any[] = (json?.feed?.results ?? []).filter((x: any) => str(x?.id) && str(x?.name));
  // "MSG (feat. SZA)" and "FRESH (Deluxe)" match as "MSG" and "FRESH": matching drops what's in brackets.
  return rows.map((x, i) => ({ key: str(x.id), titles: [str(x.name)], by: str(x.artistName).split(/,| & | feat/i)[0].trim(), weight: rows.length - i }));
}
const apple = (kind: 'songs' | 'albums') => `https://rss.marketingtools.apple.com/api/v2/us/music/most-played/100/${kind}.json`;

const keysOf = (entries: Entry[]) => entries.map((e) => e.key);

export const SOURCES: Source[] = [
  {
    name: 'AniList', cats: ['anime'], max: MAX_BOOST, byTitle: true,
    fetch: async (f) => mediaEntries(await fetchTrending(f)),
    query: (entries) => linksQuery(keysOf(entries)),
  },
  {
    name: 'Steam', cats: ['game'], max: 2, byTitle: false,
    fetch: async (f = fetch) => steamEntries(await getJson('https://api.steampowered.com/ISteamChartsService/GetMostPlayedGames/v1/', f)),
    query: (entries) => idsQuery('P1733', keysOf(entries)),
  },
  {
    name: 'Open Library', cats: ['book'], max: 2, byTitle: true,
    fetch: async (f = fetch) => openLibraryEntries(await getJson('https://openlibrary.org/trending/daily.json?limit=100', f)),
    query: (entries) => idsQuery('P648', keysOf(entries)),
  },
  {
    // ListenBrainz's listeners are a narrower crowd than the game's players (a fandom can fill its chart): a small raise.
    name: 'ListenBrainz artists', cats: ['music', 'band'], max: 1.3, byTitle: true,
    fetch: async (f = fetch) => listenBrainzArtists(await getJson('https://api.listenbrainz.org/1/stats/sitewide/artists?range=week&count=100', f)),
    query: (entries) => idsQuery('P434', keysOf(entries)),
  },
  {
    name: 'ListenBrainz albums', cats: ['album'], max: 1.3, byTitle: false,
    fetch: async (f = fetch) => listenBrainzAlbums(await getJson('https://api.listenbrainz.org/1/stats/sitewide/release-groups?range=week&count=100', f)),
    query: (entries) => idsQuery('P436', keysOf(entries)),
  },
  {
    name: 'Apple Music albums', cats: ['album'], max: 2, byTitle: true,
    fetch: async (f = fetch) => appleEntries(await getJson(apple('albums'), f)),
    query: (entries) => idsQuery('P2281', keysOf(entries)),
  },
  {
    name: 'Apple Music songs', cats: ['song'], max: 2, byTitle: true,
    fetch: async (f = fetch) => appleEntries(await getJson(apple('songs'), f)),
    query: (entries) => idsQuery('P10110', keysOf(entries)),
  },
];
