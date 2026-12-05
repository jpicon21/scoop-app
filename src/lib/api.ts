import { queryOptions, useMutation, useQueryClient, type QueryClient } from '@tanstack/react-query';
import type { Board, Edition, FriendAddedResponse, FriendInvite, FriendsResponse, GoogleAuthResponse, HistoryResponse, LeaderboardResponse, Me, MyRun, PinAuthResponse, RegisterResponse, RunBody, Sort, StatsResponse, Who } from '../../shared/types';
import { clearPlayer, getPlayer, savePlayer } from './player';
import { clearAllLocalRuns } from './results';
import { store } from './storage';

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
  // A slow or failed request is tried again before giving up: the sample's runs can't count.
  for (let attempt = 0; attempt < 3; attempt++) {
    try {
      const r = await fetch('/api/edition', { signal: AbortSignal.timeout(8000), headers: { accept: 'application/json' } });
      if (r.status === 404) break; // no edition published yet
      if (r.ok && (r.headers.get('content-type') || '').includes('json')) {
        const j = (await r.json()) as Edition;
        if (j?.date && j.hot) return j;
      }
    } catch { /* timed out or blocked: try again */ }
    await new Promise((res) => setTimeout(res, 1000 * (attempt + 1)));
  }
  // No edition (fresh deploy, local dev, or the request keeps failing): never a blank page, but a practice
  // paper, marked so the app says so and doesn't file runs the server would turn away.
  return { ...((await import('./sample-edition.json')).default as Edition), practice: true };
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

export type AdPlacement = 'front' | 'board' | 'rail';
export interface SiteConfig {
  googleClientId: string | null;
  /** Byline + PIN sign-in is on (the Worker has PIN_PEPPER). */
  pins: boolean;
  /** AdSense, when the Worker has it set up. */
  ads: { client: string; slots: Record<AdPlacement, string | null> } | null;
  contact: string | null;
}

export const configQuery = queryOptions({
  queryKey: ['config'],
  queryFn: () => api<SiteConfig>('/api/config'),
  staleTime: Infinity,
});

/**
 * Sign up. Pass a Google `credential` to create the player already linked to Google, or a `pin` to set one.
 * Runs played on this device before signing up are filed to the new byline.
 */
export function useRegister() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { username: string; credential?: string; pin?: string }) => api<RegisterResponse>('/api/players', { method: 'POST', body: JSON.stringify(v) }),
    onSuccess: (r) => { savePlayer(r); claimRuns(r.id); void flushOutbox(qc); },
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
      if (r.status === 'signed-in') switchPlayer(qc, r.player, r.token);
    },
  });
}

/**
 * Signed in as another player: drop this device's local runs (the server's copy is restored) and refetch.
 * Runs played here without a byline go to the account first.
 */
function switchPlayer(qc: QueryClient, player: Me, token: string) {
  clearAllLocalRuns();
  savePlayer({ ...player, token });
  claimRuns(player.id);
  void flushOutbox(qc).then(() => qc.invalidateQueries());
}

/** Byline + PIN sign-in (worker/players.ts signInWithPin). A plain guest on this device is merged in. */
export function usePinSignIn() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (v: { username: string; pin: string }) => api<PinAuthResponse>('/api/auth/pin', { method: 'POST', body: JSON.stringify(v) }),
    onSuccess: (r) => switchPlayer(qc, r.player, r.token),
  });
}

/** Set or change this player's PIN; `null` removes it. */
export function useSetPin() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (pin: string | null) => api<Me>('/api/me/pin', pin ? { method: 'PUT', body: JSON.stringify({ pin }) } : { method: 'DELETE' }),
    onSuccess: (m) => {
      const cur = getPlayer();
      if (cur) savePlayer({ ...cur, pin: m.pin });
      qc.setQueryData(meQuery.queryKey, m);
    },
  });
}

/** Who I am, fresh from the server (a PIN or Google may have been added on another device). */
export const meQuery = queryOptions({ queryKey: ['me'], queryFn: () => api<Me>('/api/me') });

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
// A filed run waits on this device until the Worker has it, so one that never got through (offline, a browser
// extension in the way, the tab closed) is sent again on the next visit. Kept per player. Runs played without a
// byline wait as ANON's until the player signs up or in (claimRuns), then go to that byline.
const OUTBOX = 'scoop:outbox';
const ANON = 'anon';
type Queued = RunBody & { pid: string };
const queued = (): Queued[] => { try { return JSON.parse(store.get(OUTBOX) ?? '[]') as Queued[]; } catch { return []; } };
const setQueued = (l: Queued[]) => (l.length ? store.set(OUTBOX, JSON.stringify(l)) : store.del(OUTBOX));
const same = (x: Queued, run: RunBody, pid: string) => x.pid === pid && x.date === run.date && x.mode === run.mode;
const unqueue = (run: RunBody, pid?: string) => pid && setQueued(queued().filter((x) => !same(x, run, pid)));
/** This player's runs that haven't reached the server yet. */
export const unsentRuns = (pid: string): RunBody[] =>
  queued().filter((x) => x.pid === pid).map((x) => ({ date: x.date, mode: x.mode, answers: x.answers, ...(x.aid ? { aid: x.aid } : {}) }));
/**
 * The random id this browser sends a day's anonymous runs under: a new one each edition day, so days can't be
 * linked. The server counts them in the day's averages; a byline made later takes them over (`aid` in the run).
 */
function anonId(date: string): string {
  try { const a = JSON.parse(store.get('scoop:aid') ?? 'null') as { date: string; id: string } | null; if (a?.date === date) return a.id; } catch { /* make a new one */ }
  const id = crypto.randomUUID?.() ?? `${Math.random().toString(36).slice(2)}-${Date.now().toString(36)}`;
  store.set('scoop:aid', JSON.stringify({ date, id }));
  return id;
}
/** Keeps a run played without a byline, for whoever signs up or in on this device. */
const keepRun = (run: RunBody) => setQueued([...queued().filter((x) => !same(x, run, ANON)), { ...run, pid: ANON }]);
/** Runs played here without a byline now belong to `pid` (unless it already has one queued for that section). */
function claimRuns(pid: string) {
  const all = queued();
  setQueued(all.filter((x) => x.pid !== ANON || !all.some((y) => same(y, x, pid))).map((x) => (x.pid === ANON ? { ...x, pid } : x)));
}
/** Sends the signed-in player's queued runs now, one at a time; what can't go yet stays queued. */
async function flushOutbox(qc: QueryClient) {
  const pid = getPlayer()?.id;
  if (!pid) return;
  for (const run of unsentRuns(pid)) {
    try {
      await api('/api/runs', { method: 'POST', body: JSON.stringify(run) });
      unqueue(run, pid);
    } catch (e) {
      if (e instanceof ApiError && e.status < 500 && e.status !== 408 && e.status !== 429) unqueue(run, pid);
    }
  }
  for (const k of ['leaderboard', 'history', 'stats', 'my-runs']) qc.invalidateQueries({ queryKey: [k] });
}

export function useSubmitRun() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (run: RunBody) => api<{ recorded: boolean; streak: number; points: number }>('/api/runs', { method: 'POST', body: JSON.stringify(run), keepalive: true }),
    onMutate: (run) => {
      const pid = getPlayer()?.id;
      if (pid) setQueued([...queued().filter((x) => !same(x, run, pid)), { ...run, pid }]);
      return pid;
    },
    // 400/401/404 (a bad run, unknown player, or a day no longer open) won't get better on retry.
    retry: (n, e) => !(e instanceof ApiError && e.status < 500) && n < 2,
    onSuccess: (_r, run, pid) => unqueue(run, pid),
    // Those also leave the outbox; rate limits, server errors and network failures stay for next time.
    onError: (e, run, pid) => { if (e instanceof ApiError && e.status < 500 && e.status !== 408 && e.status !== 429) unqueue(run, pid); },
    onSettled: () => { for (const k of ['leaderboard', 'history', 'stats']) qc.invalidateQueries({ queryKey: [k] }); },
  });
}

/**
 * Files a finished run: sent now with a byline. Without one it's kept on this device for a byline made later, and
 * sent anonymously for the day's averages and "Top N%" (once; if that doesn't get through, it just isn't counted).
 */
export function useFileRun() {
  const submit = useSubmitRun();
  const qc = useQueryClient();
  return (run: RunBody) => {
    if (getPlayer()) return submit.mutate(run);
    const anon = { ...run, aid: anonId(run.date) };
    keepRun(anon);
    api('/api/runs/anon', { method: 'POST', body: JSON.stringify(anon), keepalive: true })
      .then(() => qc.invalidateQueries({ queryKey: ['stats'] }), () => {});
  };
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

export interface StandingsParams { board: Board; sort: Sort; who: Who }
export const leaderboardQuery = (s: StandingsParams, playerId: string | undefined) =>
  queryOptions({
    queryKey: ['leaderboard', s.board, s.sort, s.who, playerId ?? null],
    queryFn: () => api<LeaderboardResponse>(`/api/leaderboard?board=${s.board}&sort=${s.sort}&who=${s.who}`),
    staleTime: 30_000,
  });

/* ---------- friends ---------- */
export const friendsQuery = (playerId: string) =>
  queryOptions({ queryKey: ['friends', playerId], queryFn: () => api<FriendsResponse>('/api/friends'), staleTime: 60_000 });

/** Whose friend link this is (no sign-in needed). A bad link isn't tried again. */
export const inviteQuery = (code: string) =>
  queryOptions({ queryKey: ['friend-invite', code], queryFn: () => api<FriendInvite>(`/api/friends/invite/${encodeURIComponent(code)}`), staleTime: 5 * 60_000, retry: false });

const friendsChanged = (qc: QueryClient) => { for (const k of ['friends', 'leaderboard']) qc.invalidateQueries({ queryKey: [k] }); };

/** Opens a friend link as the signed-in player: its owner and they are friends, both ways. */
export function useAcceptInvite() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (code: string) => api<FriendAddedResponse>('/api/friends', { method: 'POST', body: JSON.stringify({ code }) }),
    onSuccess: () => friendsChanged(qc),
  });
}

/** Stops being friends with a byline, both ways. */
export function useRemoveFriend() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: (username: string) => api<FriendsResponse>(`/api/friends/${encodeURIComponent(username)}`, { method: 'DELETE' }),
    onSuccess: () => friendsChanged(qc),
  });
}
