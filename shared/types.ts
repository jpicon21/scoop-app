// Types shared by the Worker (which builds, serves and scores editions) and the web app (which plays them).

export interface HotItem { n: string; v: number; a?: string[] }
export interface PulseItem { n: string; s: string; v: number; t: string }
export interface SpikeItem { n: string; s: string; d: number[] }
export interface Edition {
  date: string;            // the day the views are from (UTC), YYYY-MM-DD
  spikeStart: string;      // first day of each spike series
  top: { n: string; v: number };
  hot: Record<string, HotItem[]>;
  pulse: PulseItem[];
  spike: SpikeItem[];
}

export const MODE_IDS = ['hot', 'pulse', 'spike'] as const;
export type Mode = (typeof MODE_IDS)[number];

/** How a run ended. "quit" = the player left mid-run. */
export type RunEnd = 'miss' | 'timeout' | 'clear' | 'quit';
/** One question in a run, already worded for sharing. */
export interface RunEntry { q: string; a: string; ok: boolean; pts: number }
export interface RunLog { mode: Mode; streak: number; points: number; end: RunEnd; entries: RunEntry[] }

/**
 * What the app submits: the raw answers, in order. The Worker replays them against the
 * stored edition to get the streak and points, so a client can't just claim a score.
 * hot: typed answers. pulse: "up" | "down". spike: the picked topic's slug.
 */
export interface RunBody { date: string; mode: Mode; answers: string[]; end: RunEnd }

export const USERNAME_RE = /^[A-Za-z0-9_]{3,20}$/;
export const USERNAME_RULE = '3 to 20 letters, numbers or underscores.';
export interface Player { id: string; username: string }
/** The signed-in player. `email` is set once they've linked Google. */
export interface Me extends Player { email: string | null }
export interface RegisterResponse extends Me { token: string }
export type GoogleAuthResponse =
  | { status: 'linked'; player: Me }                                   // this device's player is now saved to Google
  | { status: 'signed-in'; player: Me; token: string; merged: number } // switched to the Google account's player
  | { status: 'needs-username' };                                      // new Google account: pick a username to finish

/** One of my runs, with raw answers so the app can rebuild its share log on another device. */
export interface MyRun { date: string; mode: Mode; streak: number; points: number; ended: RunEnd; answers: string[] }
export interface HistoryDay { date: string; runs: Partial<Record<Mode, { streak: number; points: number }>>; points: number; pages: number }
export interface HistoryResponse {
  days: HistoryDay[];
  /** Daily streak = consecutive editions with at least one section played. */
  daily: { current: number; best: number };
  totals: { points: number; days: number; bestStreak: number };
}

export type Scope = 'day' | 'all';
/** "edition" = all three sections together. */
export type Board = Mode | 'edition';
export type Sort = 'points' | 'streak';
export interface LeaderRow { rank: number; username: string; points: number; streak: number; days: number; runs: number }
export interface LeaderboardResponse {
  scope: Scope; date: string | null; board: Board; sort: Sort;
  players: number; rows: LeaderRow[]; me: LeaderRow | null;
}

export interface StatsResponse { date: string; results: { mode: Mode; pages: number; players: number }[] }
