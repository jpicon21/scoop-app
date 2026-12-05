// The run being played, kept outside React so the home screen and the play scene share it.
import { useSyncExternalStore } from 'react';
import type { Edition, Mode, RunBody, RunLog } from '../../shared/types';
import { capFor, replay } from '../../shared/game';
import { setLog, setResult } from '../lib/results';
import { hotResolver } from '../lib/hotCheck';

/** `points` is what the run stands at. */
export interface LiveRun { date: string; mode: Mode; cap: number; answers: string[]; right: number; inRow: number; points: number }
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
  live = { date: edition.date, mode, cap: capFor(edition, mode), answers: [], right: 0, inRow: 0, points: 0 };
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
 * Files the run: scores it with the same replay the server uses and saves it. Returns what to submit
 * to the server (null if there was no run). Leaving mid-run files what you had.
 */
export function fileRun(edition: Edition): RunBody | null {
  const r = live;
  if (!r) return null;
  live = null;
  let log: RunLog;
  try { log = replay(edition, r.mode, r.answers, hotResolver(edition)); } catch {
    log = { mode: r.mode, streak: 0, right: r.right, points: r.points, end: 'quit', entries: [] };
  }
  setLog(r.date, r.mode, log);
  focus = r.mode;
  emit();
  return { date: r.date, mode: r.mode, answers: r.answers };
}

const subscribe = (f: () => void) => { subs.add(f); return () => subs.delete(f); };
export const useScore = () => useSyncExternalStore(subscribe, () => score);
