// Sign-in PINs: 6 digits a player can set to sign in as their byline on another device, without Google.
// Only HMAC-SHA256(PIN_PEPPER, "<player id>:<pin>") is stored. PIN_PEPPER is a Worker secret, so a copy of the
// database alone isn't enough to try all million PINs, and the player id makes the same PIN differ per player.
// Guessing online is stopped by locking a PIN after wrong tries (signInWithPin in players.ts).

/** Wrong tries in a row before a lock; the first lock's length and the longest, in minutes (each lock doubles). */
export const LOCK_AFTER = 5, FIRST_LOCK_MIN = 15, MAX_LOCK_MIN = 24 * 60;

const enc = new TextEncoder();
const keys = new Map<string, Promise<CryptoKey>>();
function key(pepper: string) {
  let k = keys.get(pepper);
  if (!k) keys.set(pepper, (k = crypto.subtle.importKey('raw', enc.encode(pepper), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])));
  return k;
}

/** What's stored for `pin`: hex HMAC-SHA256. */
export async function pinHash(pepper: string, playerId: string, pin: string) {
  const mac = await crypto.subtle.sign('HMAC', await key(pepper), enc.encode(`${playerId}:${pin}`));
  return [...new Uint8Array(mac)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** Whether `pin` is the one stored, compared in constant time. */
export async function pinMatches(pepper: string, playerId: string, pin: string, stored: string) {
  const got = enc.encode(await pinHash(pepper, playerId, pin)), want = enc.encode(stored);
  return got.length === want.length && crypto.subtle.timingSafeEqual(got, want);
}

/** "15 minutes", "2 hours": how long until a lock (a SQLite UTC datetime) ends. */
export function lockLeft(until: string, now = Date.now()) {
  const min = Math.max(1, Math.ceil((Date.parse(`${until.replace(' ', 'T')}Z`) - now) / 60e3));
  if (min < 90) return `${min} minute${min === 1 ? '' : 's'}`;
  const h = Math.round(min / 60);
  return `${h} hours`;
}
