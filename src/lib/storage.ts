// localStorage with an in-memory fallback (Safari private mode, storage disabled, etc).
const mem: Record<string, string> = {};

export const store = {
  get(k: string): string | null {
    try { return localStorage.getItem(k) ?? mem[k] ?? null; } catch { return mem[k] ?? null; }
  },
  set(k: string, v: string | number) {
    mem[k] = String(v);
    try { localStorage.setItem(k, String(v)); } catch { /* memory only */ }
  },
  del(k: string) {
    delete mem[k];
    try { localStorage.removeItem(k); } catch { /* memory only */ }
  },
};

/** Anonymous per-browser id, used so only a device's first run per mode per day counts. */
export const deviceId = (() => {
  let d = store.get('scoop:device');
  if (!d) {
    d = Math.random().toString(36).slice(2) + Date.now().toString(36);
    store.set('scoop:device', d);
  }
  return d;
})();
