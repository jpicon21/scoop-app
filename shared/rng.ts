// Seeded RNG so every player gets the same order for a given day and section.
// FNV-1a hash of the key seeds a mulberry32 generator. Must stay byte-for-byte stable:
// changing it would reshuffle the day's puzzles for players mid-day.

export interface Rng { next(): number; shuffle<T>(a: T[]): T[] }

export function makeRng(key: string): Rng {
  let seed = [...key].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261) >>> 0;
  const next = () => {
    seed = (seed + 0x6d2b79f5) >>> 0;
    let t = seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  const shuffle = <T,>(a: T[]) => {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
    return a;
  };
  return { next, shuffle };
}
