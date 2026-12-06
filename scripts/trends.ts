// Second opinions for What's Hot. Wikipedia views are every list's score; a source that knows a category better
// (what its fans are watching, playing, reading or listening to right now) raises the answers it has trending,
// and never replaces or lowers anything: an answer the source doesn't know keeps its views, and a night the source
// can't be reached is a night ranked by views alone.
//
// A source gives entries (something trending, with a weight). Each is matched to one of the day's answers: by a
// Wikidata identifier (the item with that AniList, Steam, MusicBrainz or Open Library id), else, where the source
// allows it, by a title only one answer goes by. An answer's trend is the sum over what matched it. Answers are
// ranked by trend and raised: ×max for the first, falling evenly to no raise at the REACH-th.
import { norm } from '../shared/format';

/** Something trending at a source: its id there (`key`, as in the links), the titles to match by, and how much. */
export interface Entry { key: string; titles: string[]; weight: number; /** titles to accept as spellings when matched by id */ names?: string[]; /** whose it is (a song's or album's artist), to tell same-titled answers apart */ by?: string }
/** What a source adds to one answer: how much its score is raised, and the titles the source knows it by. */
export interface Trend { boost: number; trending: number; names: string[] }
/** How many answers down a raise reaches. */
export const REACH = 100;

/** The SPARQL for Wikidata's items with one of these values of an identifier property (P1733, P434...). */
export function idsQuery(prop: string, ids: string[]): string {
  return `SELECT ?id ?i WHERE { VALUES ?id { ${ids.filter((x) => /^[\w/.:-]+$/.test(x)).map((x) => `"${x}"`).join(' ')} } ?i wdt:${prop} ?id }`;
}

/**
 * Reads a links query's results (?id ?i, with an optional ?k prefix for the key and ?up for the series an item is
 * part of): per key, the items it could be, its own first.
 */
export function parseLinks(bindings: Record<string, { value: string }>[]): Map<string, string[]> {
  const q = (u?: string) => (u && /\/Q\d+$/.test(u) ? u.slice(u.lastIndexOf('/') + 1) : '');
  const own = new Map<string, string[]>(), up = new Map<string, string[]>();
  for (const b of bindings) {
    const i = q(b.i?.value), u = q(b.up?.value);
    if (!b.id?.value || !i) continue;
    const key = `${b.k?.value ?? ''}${b.id.value}`;
    const a = own.get(key) ?? own.set(key, []).get(key)!;
    if (!a.includes(i)) a.push(i);
    if (u) { const x = up.get(key) ?? up.set(key, []).get(key)!; if (!x.includes(u)) x.push(u); }
  }
  return new Map([...own].map(([k, a]) => [k, [...a, ...(up.get(k) ?? []).filter((u) => !a.includes(u))]]));
}

/**
 * Matches entries to the answers (`items`: each answer's item and the names it goes by) and works out the raises.
 * `byTitle`: also match by title (not for sources whose titles are shared by many things, like albums). `names`
 * come from entries matched by id only: a title match is a guess, and a guess shouldn't add accepted spellings.
 */
export function matchEntries(entries: Entry[], links: Map<string, string[]>, items: { q: string; names: string[] }[], opts: { max: number; byTitle: boolean }): Map<string, Trend> {
  const known = new Set(items.map((x) => x.q));
  // A name several answers share (a film and its series) can't pick one.
  const byName = new Map<string, string | null>();
  if (opts.byTitle) for (const x of items) for (const k of new Set(x.names.map(norm).filter((k) => k.length >= 3))) byName.set(k, byName.has(k) && byName.get(k) !== x.q ? null : x.q);
  // Whose each answer is, where an article's title says ("Golden (Harry Styles song)"), by title.
  const owned = new Map<string, { q: string; by: string }[]>(), owners = new Map<string, string[]>();
  if (opts.byTitle) for (const x of items) for (const n of x.names) {
    const m = /^(.+?)\s*\((.+)\s(?:song|album|EP|mixtape|soundtrack)\)$/i.exec(n), by = m && norm(m[2]);
    if (!m || !by) continue;
    (owned.get(norm(m[1])) ?? owned.set(norm(m[1]), []).get(norm(m[1]))!).push({ q: x.q, by });
    (owners.get(x.q) ?? owners.set(x.q, []).get(x.q)!).push(by);
  }
  const same = (a: string, b: string) => a.includes(b) || b.includes(a);
  /** The answer a title means: the only one that goes by it, or, with an artist, the one that is theirs. */
  const titled = (t: string, artist: string): string | undefined => {
    const k = norm(t), hit = byName.get(k);
    if (hit) return !artist || !owners.has(hit) || owners.get(hit)!.some((o) => same(o, artist)) ? hit : undefined; // someone else's
    if (hit === null && artist) {
      const qs = [...new Set((owned.get(k) ?? []).filter((o) => same(o.by, artist)).map((o) => o.q))];
      if (qs.length === 1) return qs[0];
    }
  };

  const out = new Map<string, Trend>();
  for (const e of entries) {
    let q = (links.get(e.key) ?? []).find((x) => known.has(x));
    const byId = !!q;
    if (!q) for (const t of e.titles) { q = titled(t, norm(e.by ?? '')); if (q) break; }
    if (!q) continue;
    const x = out.get(q) ?? out.set(q, { boost: 1, trending: 0, names: [] }).get(q)!;
    x.trending += e.weight;
    if (byId) for (const t of e.names ?? []) if (!x.names.includes(t)) x.names.push(t);
  }
  const ranked = [...out.entries()].filter(([, x]) => x.trending > 0).sort((a, b) => b[1].trending - a[1].trending || (a[0] < b[0] ? -1 : 1));
  ranked.forEach(([, x], i) => { x.boost = Math.round((1 + (opts.max - 1) * Math.max(0, 1 - i / REACH)) * 1000) / 1000; });
  return out;
}

/** Two sources' raises for one category: an answer keeps the larger, and both sources' titles. */
export function mergeTrends(a: Map<string, Trend> | undefined, b: Map<string, Trend>): Map<string, Trend> {
  if (!a) return b;
  const out = new Map(a);
  for (const [q, y] of b) {
    const x = out.get(q);
    out.set(q, x ? { boost: Math.max(x.boost, y.boost), trending: x.trending + y.trending, names: [...new Set([...x.names, ...y.names])] } : y);
  }
  return out;
}
