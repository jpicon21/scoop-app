// Titles -> Wikidata items from English Wikipedia's database dumps, for the nightly (scripts/nightly.ts): one download
// in place of hundreds of thousands of API lookups when many titles are new (a cold cache, a bigger pool). Two tables,
// published twice a month (https://dumps.wikimedia.org/enwiki/latest/):
//   page_props: each page's Wikidata item (pp_propname 'wikibase_item'), by page id;
//   redirect: each redirect's target title, by page id.
// The day's pageview dump gives each title's page id. Pages newer than the dumps aren't in them: the API looks those up.

/** A page_props row with a Wikidata item: `(12,'wikibase_item','Q6199',NULL),` */
const PROP_ROW = /^\((\d+),'wikibase_item','(Q\d+)',/;
/** A redirect row to an article (namespace 0): `(1457,0,'Alzheimer\'s_disease','',''),` */
const REDIRECT_ROW = /^\((\d+),0,'((?:[^'\\]|\\.)*)',/;
const unescape = (s: string) => s.replace(/\\(.)/g, '$1');

/** Reads a page_props row: the page id and its Wikidata item, if it has one. */
export function parseProp(line: string): [number, string] | undefined {
  const m = PROP_ROW.exec(line);
  return m ? [Number(m[1]), m[2]] : undefined;
}

/** Reads a redirect row: the redirect's page id and the title it points to (underscores, as in the pageview dump). */
export function parseRedirect(line: string): [number, string] | undefined {
  const m = REDIRECT_ROW.exec(line);
  return m ? [Number(m[1]), unescape(m[2])] : undefined;
}

/**
 * Each title's Wikidata item: its own page's, or for a redirect, its target's. Titles the dumps can't answer (pages
 * newer than the dumps, a target nobody read) are left out, for the API.
 */
export function resolveTitles(titles: string[], pageIds: Map<string, number>, items: Map<number, string>, redirects: Map<number, string>): Map<string, string> {
  const out = new Map<string, string>();
  for (const t of titles) {
    const id = pageIds.get(t);
    if (id == null) continue;
    let q = items.get(id);
    if (!q) {
      const target = redirects.get(id), tid = target != null ? pageIds.get(target) : undefined;
      if (tid != null) q = items.get(tid);
    }
    if (q) out.set(t, q);
  }
  return out;
}
