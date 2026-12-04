// The signed-up player on this device: id, username and the bearer token the server issued.
import { useSyncExternalStore } from 'react';
import type { RegisterResponse } from '../../shared/types';
import { store } from './storage';

export type LocalPlayer = RegisterResponse;
const KEY = 'scoop:player';
const listeners = new Set<() => void>();

let raw: string | null = store.get(KEY);
let parsed: LocalPlayer | null = parse(raw);
function parse(s: string | null): LocalPlayer | null {
  try { const p = s ? JSON.parse(s) : null; return p?.id && p.token && p.username ? { email: null, pin: false, ...p } : null; } catch { return null; }
}

export const getPlayer = () => parsed;

export function savePlayer(p: LocalPlayer) {
  raw = JSON.stringify(p);
  parsed = p;
  store.set(KEY, raw);
  listeners.forEach((l) => l());
}

export function clearPlayer() {
  raw = null;
  parsed = null;
  store.del(KEY);
  listeners.forEach((l) => l());
}

export const usePlayer = () =>
  useSyncExternalStore((cb) => { listeners.add(cb); return () => listeners.delete(cb); }, getPlayer);
