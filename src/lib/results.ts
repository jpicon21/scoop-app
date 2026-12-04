// Today's per-section results on this device, persisted in localStorage and readable from React.
// `pages` (right answers) updates live during a run; `log` (questions, answers, points) is written when a run is filed.
import { useSyncExternalStore } from 'react';
import { MODE_IDS, type Mode, type RunLog } from '../../shared/types';
import { store } from './storage';

export type Results = Record<Mode, number | null>;
export type Logs = Record<Mode, RunLog | null>;

const key = (date: string, m: Mode) => `scoop:${date}:${m}`;
const logKey = (date: string, m: Mode) => `scoop:${date}:${m}:log`;
const listeners = new Set<() => void>();
let version = 0;
const emit = () => { version++; listeners.forEach((l) => l()); };

export function getResults(date: string): Results {
  const out = {} as Results;
  for (const m of MODE_IDS) {
    const v = store.get(key(date, m));
    out[m] = v == null ? null : Number(v);
  }
  return out;
}

export function getLogs(date: string): Logs {
  const out = {} as Logs;
  for (const m of MODE_IDS) {
    try { out[m] = JSON.parse(store.get(logKey(date, m)) || 'null'); } catch { out[m] = null; }
  }
  return out;
}

export function setResult(date: string, m: Mode, pages: number) {
  store.set(key(date, m), pages);
  emit();
}

export function setLog(date: string, m: Mode, log: RunLog) {
  store.set(logKey(date, m), JSON.stringify(log));
  store.set(key(date, m), log.right ?? log.streak);
  emit();
}

export function clearResults(date: string) {
  MODE_IDS.forEach((m) => { store.del(key(date, m)); store.del(logKey(date, m)); });
  emit();
}

/** Forget every day's local results (on sign-out, or when switching to another account). */
export function clearAllLocalRuns() {
  try {
    for (const k of Object.keys(localStorage)) if (/^scoop:\d{4}-\d{2}-\d{2}:/.test(k)) store.del(k);
  } catch { /* storage unavailable */ }
  emit();
}

const subscribe = (cb: () => void) => { listeners.add(cb); return () => listeners.delete(cb); };
const useVersion = () => useSyncExternalStore(subscribe, () => version);

export function useResults(date: string): Results { useVersion(); return getResults(date); }
export function useLogs(date: string): Logs { useVersion(); return getLogs(date); }
