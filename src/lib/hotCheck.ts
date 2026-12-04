// Judging What's Hot guesses. Deep editions keep their lists on the server, so each guess is a quick
// request; older editions ship their lists and are judged here. Every answer is remembered so the run
// can be replayed (scored and logged) the same way the server will.
import { useMemo } from 'react';
import { queryOptions, useQuery } from '@tanstack/react-query';
import type { Edition, HotKey, HotMatch } from '../../shared/types';
import { hotStart, listFromBuckets, localMatch, type HotEntry, type HotResolve } from '../../shared/game';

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

/** A deep edition's whole category (thousands of entries, a few hundred KB), fetched once a day per category. */
export const hotListQuery = (date: string, cat: string) =>
  queryOptions({
    queryKey: ['hotList', date, cat],
    queryFn: async () => {
      const r = await fetch(`/api/hot/list?${new URLSearchParams({ date, cat })}`, { signal: AbortSignal.timeout(20_000) });
      if (!r.ok) throw new Error(`list failed (${r.status})`);
      return listFromBuckets((await r.json()) as HotKey[][]);
    },
    staleTime: Infinity,
    gcTime: 30 * 60e3,
    retry: 1,
  });

/**
 * Every entry in a What's Hot category, best rank first, for searching: deep editions fetch it (`loading` until it's
 * here, with the top answers meanwhile); older editions have it already. `enabled: false` waits (e.g. a closed card).
 */
export function useHotList(edition: Edition, cat: string, enabled = true): { list: HotEntry[]; loading: boolean } {
  const local = useMemo(() => hotStart(edition).hot[cat] ?? [], [edition, cat]);
  const deep = !!edition.deep && !!cat;
  const { data, isPending } = useQuery({ ...hotListQuery(edition.date, cat), enabled: deep && enabled });
  return { list: data ?? local, loading: deep && enabled && isPending };
}
