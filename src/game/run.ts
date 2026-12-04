// The run being played, kept outside React so the home screen and the play scene share it.
import { useSyncExternalStore } from 'react';
import type { Edition, Mode, RunBody, RunLog } from '../../shared/types';
import { HINT_COST, HINT_MAX, capFor, replay } from '../../shared/game';
import { setLog, setResult } from '../lib/results';
import { hotResolver } from '../lib/hotCheck';

/** `hints`: hints taken per question (Spike). `points` is what the run stands at, hints paid for: never below 0. */
export interface LiveRun { date: string; mode: Mode; cap: number; answers: string[]; right: number; inRow: number; hints: number[]; points: number }
export interface Score { answered: number; right: number; inRow: number; points: number }

let live: LiveRun | null = null;
let score: Score = { answered: 0, right: 0, inRow: 0, points: 0 };
/** The section to show on the home screen after one is filed. */
let focus: Mode | null = null;
const subs = new Set<() => void>();
const emit = () => subs.forEach((f) => f());

export const getLive = () => live;
export const takeFocus = () => { const f = focus; focus = null; return f; };

/** Starts a run. It counts from this moment: no restarting a bad one. */
export function startRun(edition: Edition, mode: Mode) {
  live = { date: edition.date, mode, cap: capFor(edition, mode), answers: [], right: 0, inRow: 0, hints: [], points: 0 };
  score = { answered: 0, right: 0, inRow: 0, points: 0 };
  setResult(edition.date, mode, 0);
  emit();
}

const rescore = (r: LiveRun) => {
  score = { answered: r.answers.length, right: r.right, inRow: r.inRow, points: r.points };
  emit();
};

/** Records the answer to the current question, worth `value` if right. */
export function answerRun(raw: string, ok: boolean, value: number) {
  const r = live;
  if (!r) return;
  r.answers.push(raw);
  if (ok) { r.inRow++; r.right++; r.points += value; } else r.inRow = 0;
  setResult(r.date, r.mode, r.right);
  rescore(r);
}

/**
 * Spike: a hint on the current question (up to HINT_MAX), paid for at once, the way replay charges it: HINT_COST
 * off the score, which never goes below 0. Returns what it cost (0 at 0 points).
 */
export function hintRun(): number {
  const r = live, i = r?.answers.length ?? 0;
  if (!r || (r.hints[i] ?? 0) >= HINT_MAX) return 0;
  r.hints[i] = (r.hints[i] ?? 0) + 1;
  const cost = Math.min(HINT_COST, r.points);
  r.points -= cost;
  rescore(r);
  return cost;
}

/**
 * Files the run: scores it with the same replay the server uses and saves it. Returns what to submit
 * to the server (null if there was no run). Leaving mid-run files what you had.
 */
export function fileRun(edition: Edition): RunBody | null {
  const r = live;
  if (!r) return null;
  live = null;
  // Hints on a question left unanswered don't count: that question is dropped.
  const used = Array.from({ length: r.answers.length }, (_, i) => r.hints[i] ?? 0);
  const hints = used.some(Boolean) ? used : undefined;
  let log: RunLog;
  try { log = replay(edition, r.mode, r.answers, hotResolver(edition), hints); } catch {
    log = { mode: r.mode, streak: 0, right: r.right, points: r.points, end: 'quit', entries: [] };
  }
  setLog(r.date, r.mode, log);
  focus = r.mode;
  emit();
  return { date: r.date, mode: r.mode, answers: r.answers, ...(hints ? { hints } : {}) };
}

const subscribe = (f: () => void) => { subs.add(f); return () => subs.delete(f); };
export const useScore = () => useSyncExternalStore(subscribe, () => score);
