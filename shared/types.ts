// Types shared by the Worker (which builds, serves and scores editions) and the web app (which plays them).

export interface HotItem { n: string; v: number; a?: string[] }
export interface PulseItem { n: string; s: string; v: number; t: string }
export interface Edition {
  date: string;            // the day the views are from (UTC), YYYY-MM-DD
  top: { n: string; v: number };
  hot: Record<string, HotItem[]>;
  pulse: PulseItem[];
  /** Spike Watch, retired Dec 5, 2026: always empty, so an app left open from before it went can still load an edition. */
  spike?: [];
  /**
   * What's Hot from the full day of Wikipedia views (the nightly job): per category, how many entries the
   * list has and its top few. The full lists stay on the server, which judges every guess. Without it,
   * What's Hot plays from `hot`, which ships whole.
   */
  deep?: Record<string, DeepList>;
  /** App only: the built-in sample, shown when the real edition couldn't be loaded. Its runs don't count. */
  practice?: boolean;
  /** The built-in sample (the practice paper; the browser tests publish it): its date is no day's, so it's never "missing". */
  sample?: boolean;
}
export interface DeepList { size: number; top: HotItem[] }
/** A What's Hot guess the server found on a category's list: `exact` false = a near miss (a typo). */
/** `k`: for a typo, the key it's a typo of (for "Did you mean"; not kept with a run). */
export interface HotMatch { n: string; v: number; rank: number; exact: boolean; k?: string }
/** One bucket of a category's match keys, as stored: [key, rank, name, views], best rank first. */
export type HotKey = [string, number, string, number];

/** The games, in play order. (Spike Watch was a third until Dec 5, 2026; its runs stay in the database but count nowhere.) */
export const MODE_IDS = ['hot', 'pulse'] as const;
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
export interface RunEntry { q: string; a: string; ok: boolean; pts: number; value?: number; why?: string; run?: number; note?: string; opts?: RunOption[] }
/** `streak` is Pulse's longest run of right guesses in a row (0 in What's Hot, which has no streaks); `right` is how many were right in all. */
export interface RunLog { mode: Mode; streak: number; right: number; points: number; end: RunEnd; entries: RunEntry[] }

/**
 * What the app submits: the raw answers, in order. The Worker replays them against the
 * stored edition to get the streak and points, so a client can't just claim a score.
 * One answer per question. hot: typed answers ("" when time ran out). pulse: "up" | "down".
 */
/** A run as the app sends it. `aid`: the day's anonymous id it was first sent under, before a byline (see anon_runs). */
export interface RunBody { date: string; mode: Mode; answers: string[]; aid?: string }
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
export interface MyRun { date: string; mode: Mode; streak: number; correct: number; points: number; ended: RunEnd; answers: string[]; /** What's Hot on a deep edition: the server's match for each answer. */ hits?: (HotMatch | null)[] | null }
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
/** Whose scores a board lists: everyone who filed today, or just me and my friends. */
export type Who = 'all' | 'friends';
/** My friends' bylines, A to Z, and the code in my friend link, /friend/<code> (`/api/friends`). */
export interface FriendsResponse { friends: string[]; code: string }
/** Whose friend link a code is (`/api/friends/invite/:code`). */
export interface FriendInvite { username: string }
/** A friend link opened: `added` and I are now friends. */
export interface FriendAddedResponse extends FriendsResponse { added: string }
/**
 * Me among my friends today: `count` friends in all; `players` of us (me included) filed today; `rank`, mine among
 * those by the day's total (null until I file).
 */
export interface FriendsStanding { count: number; players: number; rank: number | null }
/** One section's run on the day's board, with its rank among that section's players. */
export interface GameScore { points: number; right: number; streak: number; rank: number; players: number }
/** A player on the day's board: totals for the board, plus each section they played. */
export interface LeaderRow {
  rank: number; username: string; points: number; streak: number; right: number; games: Partial<Record<Mode, GameScore>>;
  /** Both games together (with any +150), and its rank by points among everyone who filed today, on every board. */
  total: { points: number; rank: number; players: number };
}
export interface LeaderboardResponse {
  date: string | null; board: Board; sort: Sort; who: Who;
  /** `rows` and each row's `rank` are among the board's players: everyone, or (who=friends) me and my friends. */
  players: number; rows: LeaderRow[]; me: LeaderRow | null;
  /** Signed in: where I stand among my friends, on every board. */
  friends: FriendsStanding | null;
}

/** Today's score distributions: `bins[i]` = players who scored [i*binSize, (i+1)*binSize) points. */
export interface Distribution { players: number; bins: number[]; /** sum of everyone's points */ points: number; /** sum of everyone's right answers */ answers: number }
export interface StatsResponse { date: string; binSize: number; modes: Partial<Record<Mode, Distribution>>; edition: Distribution }
