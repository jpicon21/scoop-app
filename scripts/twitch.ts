// Twitch, for What's Hot's "Name a Twitch streamer". The Worker notes the channels live on Twitch every hour
// (worker/twitch.ts: the top 1,000 by viewers); the nightly job adds a day of them up here, by hours watched, and
// names them the way people do: Wikidata's name for the channel's owner when it has one (its "Twitch channel ID",
// P5797: "Asmongold" for zackrawrr), else the channel's display name.
import { norm } from '../shared/format';
import type { HotItem } from '../shared/types';

/** One hour's snapshot: [login, display name, viewers] per channel live then. */
export interface TwitchSnap { at: string; live: [string, string, number][] }
/** Snapshots a day needs to be ranked: with fewer, channels live in the hours missed would be shortchanged. */
export const MIN_SNAPS = 12;

export interface Streamer { login: string; name: string; v: number }

/**
 * A day's channels, most watched first: each one's viewers summed over the hourly snapshots, which comes to about the
 * hours people watched it (scaled up for any hours missed). The display name is its latest.
 */
export function tallyTwitch(snaps: TwitchSnap[]): Streamer[] {
  const by = new Map<string, Streamer>();
  for (const s of [...snaps].sort((a, b) => (a.at < b.at ? -1 : 1))) {
    for (const [login, name, viewers] of s.live) {
      const x = by.get(login) ?? by.set(login, { login, name, v: 0 }).get(login)!;
      x.v += viewers;
      x.name = name;
    }
  }
  const scale = snaps.length ? 24 / snaps.length : 1;
  return [...by.values()].map((x) => ({ ...x, v: Math.round(x.v * scale) })).sort((a, b) => b.v - a.v || (a.login < b.login ? -1 : 1));
}

/** Wikidata's names for a channel's owner (label first, then aliases), and the item, by login. */
export type TwitchNames = Record<string, { q: string; names: string[] }>;

/** Reads the SPARQL results for every item with a Twitch channel ID (?i ?id ?l ?as, aliases joined by \u001f). */
export function parseTwitchNames(bindings: Record<string, { value: string }>[]): TwitchNames {
  const out: TwitchNames = {};
  for (const b of bindings) {
    const login = b.id?.value.toLowerCase().trim(), q = b.i?.value.slice(b.i.value.lastIndexOf('/') + 1);
    if (!login || !q || out[login]) continue;
    const names = [b.l?.value, ...(b.as?.value ? b.as.value.split('\u001f') : [])].filter((x): x is string => !!x && norm(x).length >= 3);
    out[login] = { q, names: names.slice(0, 9) };
  }
  return out;
}

const LATIN = /[a-z]/i;

/**
 * A list entry for a channel. Named by Wikidata's label when there is one ("Kai Cenat", "Asmongold"), else the display
 * name ("KaiCenat"), else (a name in another script) the login. Every other name matches too: the display name, the
 * login, Wikidata's aliases ("Tyler Blevins"), and any nicknames Claude gave the item (`nicknames`).
 */
export function streamerItem(s: Streamer, wd?: { names: string[] }, nicknames: string[] = []): HotItem {
  const n = wd?.names[0] ?? (LATIN.test(s.name) ? s.name : s.login);
  const seen = new Set([norm(n)]), a: string[] = [];
  for (const x of [s.name, s.login, ...(wd?.names.slice(1) ?? []), ...nicknames]) {
    const k = norm(x);
    if (k && !seen.has(k)) { seen.add(k); a.push(x); }
  }
  return a.length ? { n, v: s.v, a } : { n, v: s.v };
}
