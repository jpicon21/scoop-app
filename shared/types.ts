// Types shared by the Worker (which builds, serves and scores editions) and the web app (which plays them).

export interface HotItem { n: string; v: number; a?: string[] }
export interface PulseItem { n: string; s: string; v: number; t: string }
/**
 * A spike story: `d` is a month of daily views; `v` its views on the edition's day (older editions: the last of `d`).
 * Written by the nightly job's Claude pass (missing on editions built without it): `k`, what kind of story it is
 * ("athlete", "song", "event", ...: for the job's report; the question doesn't name it), and `h`, two hints about it.
 */
export interface SpikeItem { n: string; s: string; d: number[]; v?: number; k?: string; h?: string[] }
export interface Edition {
  date: string;            // the day the views are from (UTC), YYYY-MM-DD
  spikeStart: string;      // first day of each spike series
  top: { n: string; v: number };
  hot: Record<string, HotItem[]>;
  pulse: PulseItem[];
  spike: SpikeItem[];
  /**
   * What's Hot from the full day of Wikipedia views (the nightly job): per category, how many entries the
   * list has and its top few. The full lists stay on the server, which judges every guess. Without it,
   * What's Hot plays from `hot`, which ships whole.
   */
  deep?: Record<string, DeepList>;
  /** App only: the built-in sample, shown when the real edition couldn't be loaded. Its runs don't count. */
  practice?: boolean;
}
export interface DeepList { size: number; top: HotItem[] }
/** A What's Hot guess the server found on a category's list: `exact` false = a near miss (a typo). */
/** `k`: for a typo, the key it's a typo of (for "Did you mean"; not kept with a run). */
export interface HotMatch { n: string; v: number; rank: number; exact: boolean; k?: string }
/** One bucket of a category's match keys, as stored: [key, rank, name, views], best rank first. */
export type HotKey = [string, number, string, number];

export const MODE_IDS = ['hot', 'pulse', 'spike'] as const;
export type Mode = (typeof MODE_IDS)[number];

/** How a run ended. "quit" = the player left mid-run. */
/** How a run finished: 'clear' every question right, 'miss' all answered with some wrong, 'quit' left early. 'timeout' is legacy. */
export type RunEnd = 'miss' | 'timeout' | 'clear' | 'quit';
/** One choice shown when reviewing a question: what you could have answered. */
export interface RunOption { n: string; note?: string; pts?: number; right?: boolean; picked?: boolean }
/**
 * One answered question. `value` is what the question was worth and `why` the reason ("#6 on today's
 * list", "#8 vs #1 today", "7 in a row"); `run` is how many right in a row it made (0 on a miss).
 * `pts` = value when right, 0 when wrong.
 */
/**
 * `hints`: Spike hints taken on this question, and `hintCost` what they took off the score so far (less than 2 each
 * when the score was under that: it never goes below 0). Their cost isn't in `pts`, the question's own points.
 */
export interface RunEntry { q: string; a: string; ok: boolean; pts: number; value?: number; why?: string; run?: number; note?: string; opts?: RunOption[]; hints?: number; hintCost?: number }
/**
 * `streak` is Pulse's longest run of right guesses in a row (0 in What's Hot and Spike, which have no streaks);
 * `right` is how many were right in all. `points` is every question's points less `hintCost`, what the Spike `hints` taken cost (never taking the score below 0).
 */
export interface RunLog { mode: Mode; streak: number; right: number; points: number; hints?: number; hintCost?: number; end: RunEnd; entries: RunEntry[] }

/**
 * What the app submits: the raw answers, in order. The Worker replays them against the
 * stored edition to get the streak and points, so a client can't just claim a score.
 * One answer per question. hot: typed answers ("" when time ran out). pulse: "up" | "down". spike: typed answers.
 * `hints` (Spike, only when any were taken): how many hints each question used, in the same order as `answers`.
 */
/** A run as the app sends it. `aid`: the day's anonymous id it was first sent under, before a byline (see anon_runs). */
export interface RunBody { date: string; mode: Mode; answers: string[]; hints?: number[]; aid?: string }
/** The random per-day id a browser sends its anonymous runs under. */
export const AID_RE = /^[A-Za-z0-9-]{8,40}$/;

export const USERNAME_RE = /^[A-Za-z0-9_]{3,20}$/;
export const USERNAME_RULE = '3 to 20 letters, numbers or underscores.';
export const PIN_RE = /^\d{6}$/;
/** Why `pin` can't be a sign-in PIN, or null if it can. Same digit six times and straight runs are too easy to guess. */
export function pinProblem(pin: string): string | null {
  if (!PIN_RE.test(pin)) return 'A PIN is 6 digits.';
  const steps = new Set([...pin].slice(1).map((d, i) => Number(d) - Number(pin[i])));
  if (steps.size === 1 && Math.abs([...steps][0]) <= 1) return 'Too easy to guess (like 111111 or 123456). Pick another.';
  return null;
}
export interface Player { id: string; username: string }
/** The signed-in player. `email` is set once they've linked Google; `pin` once they've set a sign-in PIN. */
export interface Me extends Player { email: string | null; pin: boolean }
export interface RegisterResponse extends Me { token: string }
/** Signed in with a byline and PIN. `merged`: this browser's guest runs moved into the account. */
export interface PinAuthResponse { player: Me; token: string; merged: number }
export type GoogleAuthResponse =
  | { status: 'linked'; player: Me }                                   // this device's player is now saved to Google
  | { status: 'signed-in'; player: Me; token: string; merged: number } // switched to the Google account's player
  | { status: 'needs-username' };                                      // new Google account: pick a username to finish

/** One of my runs, with raw answers so the app can rebuild its share log on another device. */
export interface MyRun { date: string; mode: Mode; streak: number; correct: number; points: number; ended: RunEnd; answers: string[]; /** What's Hot on a deep edition: the server's match for each answer. */ hits?: (HotMatch | null)[] | null; /** Spike: hints per question. */ hints?: number[] | null }
export interface HistoryDay { date: string; runs: Partial<Record<Mode, { streak: number; correct?: number; points: number; ended: RunEnd }>>; points: number; pages: number; bonus: number }
export interface HistoryResponse {
  days: HistoryDay[];
  /** Daily streak = consecutive editions with at least one section played. */
  daily: { current: number; best: number };
  totals: { points: number; days: number; bestStreak: number };
}

/** "edition" = all three sections together. */
export type Board = Mode | 'edition';
export type Sort = 'points' | 'streak';
/** One section's run on the day's board, with its rank among that section's players. */
export interface GameScore { points: number; right: number; streak: number; rank: number; players: number }
/** A player on the day's board: totals for the board, plus each section they played. */
export interface LeaderRow {
  rank: number; username: string; points: number; streak: number; right: number; games: Partial<Record<Mode, GameScore>>;
  /** All three sections together (with any +150), and its rank by points among everyone who filed today, on every board. */
  total: { points: number; rank: number; players: number };
}
export interface LeaderboardResponse {
  date: string | null; board: Board; sort: Sort;
  players: number; rows: LeaderRow[]; me: LeaderRow | null;
}

/** Today's score distributions: `bins[i]` = players who scored [i*binSize, (i+1)*binSize) points. */
export interface Distribution { players: number; bins: number[]; /** sum of everyone's points */ points: number; /** sum of everyone's right answers */ answers: number }
export interface StatsResponse { date: string; binSize: number; modes: Partial<Record<Mode, Distribution>>; edition: Distribution }
