// A small in-memory cache for database reads, per Worker instance (isolate). Cloudflare reuses an isolate for
// many requests, so popular reads (today's edition, the leaderboard, What's Hot answer buckets) are served
// from memory instead of D1 most of the time. Each isolate has its own copy, so a value can be up to its TTL
// stale; only use it for data that's the same for every player. Concurrent misses for the same key share one
// read. (Cloudflare's own edge cache would bill every static file as a Worker request; this doesn't.)

/**
 * Most entries kept per isolate; the oldest go first. What's Hot buckets are the bulk (a few KB to ~50 KB each), plus
 * a whole category's list for /api/hot/list (0.3 to 1.5 MB each, a few at a time).
 */
const MAX_ENTRIES = 400;

const store = new Map<string, { at: number; ttl: number; value: Promise<unknown> }>();

/** The cached value for `key` if it's younger than `ttlMs`, else `load()`'s (which is then cached). */
export function memo<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
  const now = Date.now(), hit = store.get(key);
  if (hit && now - hit.at < hit.ttl) return hit.value as Promise<T>;
  const value = load();
  const entry = { at: now, ttl: ttlMs, value };
  store.delete(key); // re-insert at the end: Map order is age order
  store.set(key, entry);
  // A failed read isn't cached.
  value.catch(() => { if (store.get(key) === entry) store.delete(key); });
  while (store.size > MAX_ENTRIES) store.delete(store.keys().next().value!);
  return value;
}

/** Drops every key starting with `prefix` (in this isolate; others expire on their TTL). */
export function forget(prefix: string) {
  for (const k of store.keys()) if (k.startsWith(prefix)) store.delete(k);
}
