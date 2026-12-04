// Judging What's Hot guesses. Deep editions keep their lists on the server, so each guess is a quick
// request; older editions ship their lists and are judged here. Every answer is remembered so the run
// can be replayed (scored and logged) the same way the server will.
import type { Edition, HotMatch } from '../../shared/types';
import { hotStart, localMatch, type HotResolve } from '../../shared/game';

const seen = new Map<string, HotMatch | null>();
const key = (date: string, cat: string, input: string) => `${date}\u0000${cat}\u0000${input}`;

export async function checkHot(edition: Edition, cat: string, input: string): Promise<HotMatch | null> {
  const k = key(edition.date, cat, input);
  if (seen.has(k)) return seen.get(k)!;
  let m: HotMatch | null;
  if (edition.deep) {
    const r = await fetch(`/api/hot/check?${new URLSearchParams({ date: edition.date, cat, q: input })}`, { signal: AbortSignal.timeout(6000) });
    if (!r.ok) throw new Error(`check failed (${r.status})`);
    m = ((await r.json()) as { match: HotMatch | null }).match;
  } else {
    m = localMatch(hotStart(edition).hot[cat], input);
  }
  seen.set(k, m);
  return m;
}

/** For replaying a run played on this device (deep editions only; older ones judge locally anyway). */
export const hotResolver = (edition: Edition): HotResolve | undefined =>
  edition.deep ? (cat, input) => seen.get(key(edition.date, cat, input)) ?? null : undefined;
