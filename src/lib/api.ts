import { queryOptions, useMutation, useQueryClient } from '@tanstack/react-query';
import type { Board, Edition, GoogleAuthResponse, HistoryResponse, LeaderboardResponse, Me, MyRun, RegisterResponse, RunBody, Sort, StatsResponse } from '../../shared/types';
import { clearPlayer, getPlayer, savePlayer } from './player';
import { clearAllLocalRuns } from './results';

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  const p = getPlayer();
  const headers = new Headers(init.headers);
  if (p) headers.set('authorization', `Bearer ${p.token}`);
  if (init.body) headers.set('content-type', 'application/json');
  const r = await fetch(path, { ...init, headers });
  const body = (r.headers.get('content-type') || '').includes('json') ? await r.json() : null;
  if (!r.ok) throw new ApiError(r.status, body?.error || `Request failed (${r.status})`);
  return body as T;
}

/* ---------- edition ---------- */
async function fetchEdition(): Promise<Edition> {
  try {
    const r = await fetch('/api/edition', { signal: AbortSignal.timeout(4000), headers: { accept: 'application/json' } });
    if (r.ok && (r.headers.get('content-type') || '').includes('json')) {
      const j = (await r.json()) as Edition;
      if (j?.date && j.hot) return j;
    }
  } catch { /* fall through to the sample */ }
  // No edition yet (fresh deploy, local dev without a build): never show a blank page.
  return (await import('./sample-edition.json')).default as Edition;
}

export const editionQuery = queryOptions({
  queryKey: ['edition', 'latest'],
  queryFn: fetchEdition,
  staleTime: 5 * 60_000,
});

/* ---------- players ---------- */
export const usernameAvailableQuery = (u: string) =>
  queryOptions({
    queryKey: ['username-available', u.toLowerCase()],
    queryFn: () => api<{ available: boolean; reason?: string }>(`/api/players/available?u=${encodeURIComponent(u)}`),
    staleTime: 10_000,
  });

export type AdPlacement = 'results' | 'board' | 'rail';
export interface SiteConfig {
  googleClientId: string | null;
  /** AdSense, when the Worker has it set up. */
  ads: { client: string; slots: Record<AdPlacement, string | null> } | null;
  contact: string | null;
}

export const configQuery = queryOptions({
  queryKey: ['config'],
  queryFn: () => api<SiteConfig>('/api/config'),
  staleTime: Infinity,
});

/** Sign up. Pass a Google `credential` to create the player already linked to Google. */
export function useRegister() {
  return useMutation({
    mutationFn: (v: { username: string; credential?: string }) => api<RegisterResponse>('/api/players', { method: 'POST', body: JSON.stringify(v) }),
    onSuccess: savePlayer,
  });
}

/** Google sign-in: links this player, or switches to the Google account's player (see worker/players.ts). */
export function useGoogleAuth() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (credential: string) => api<GoogleAuthResponse>('/api/auth/google', { method: 'POST', body: JSON.stringify({ credential }) }),
    onSuccess: (r) => {
      const cur = getPlayer();
      if (r.status === 'linked' && cur) savePlayer({ ...cur, ...r.player });
      if (r.status === 'signed-in') {
        // Another player now: drop this device's local runs; the server's copy (merged) is restored below.
        clearAllLocalRuns();
        savePlayer({ ...r.player, token: r.token });
        qc.invalidateQueries();
      }
    },
  });
}

export function useLogout() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: () => api<{ ok: true }>('/api/auth/logout', { method: 'POST' }).catch(() => null),
    onSettled: () => { clearAllLocalRuns(); clearPlayer(); qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'edition' && q.queryKey[0] !== 'config' }); },
  });
}

export function useRename() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (username: string) => api<Me>('/api/me', { method: 'PATCH', body: JSON.stringify({ username }) }),
    onSuccess: (p) => {
      const cur = getPlayer();
      if (cur) savePlayer({ ...cur, username: p.username });
      qc.invalidateQueries({ queryKey: ['leaderboard'] });
    },
  });
}

/* ---------- runs + standings ---------- */
export function useSubmitRun() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (run: RunBody) => api<{ recorded: boolean; streak: number; points: number }>('/api/runs', { method: 'POST', body: JSON.stringify(run), keepalive: true }),
    // 404 = the sample edition (nothing to score against); 400/401 won't get better on retry.
    retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2,
    onSettled: () => { for (const k of ['leaderboard', 'history', 'stats']) qc.invalidateQueries({ queryKey: [k] }); },
  });
}

export const myRunsQuery = (date: string, playerId: string) =>
  queryOptions({
    queryKey: ['my-runs', date, playerId],
    queryFn: () => api<MyRun[]>(`/api/runs?date=${date}`),
    staleTime: 60_000,
  });

export const historyQuery = (playerId: string) =>
  queryOptions({
    queryKey: ['history', playerId],
    queryFn: () => api<HistoryResponse>('/api/history'),
    staleTime: 30_000,
  });

export const statsQuery = (date: string) =>
  queryOptions({
    queryKey: ['stats', date],
    queryFn: () => api<StatsResponse>(`/api/stats/${date}`),
    staleTime: 60_000,
  });

export interface StandingsParams { board: Board; sort: Sort }
export const leaderboardQuery = (s: StandingsParams, playerId: string | undefined) =>
  queryOptions({
    queryKey: ['leaderboard', s.board, s.sort, playerId ?? null],
    queryFn: () => api<LeaderboardResponse>(`/api/leaderboard?board=${s.board}&sort=${s.sort}`),
    staleTime: 30_000,
  });
