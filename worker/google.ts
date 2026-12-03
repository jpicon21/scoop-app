// Verifies a Google Sign-In ID token (a JWT signed by Google) without any libraries:
// fetch Google's public keys, check the RS256 signature with Web Crypto, then check the claims.
const GOOGLE_JWKS = 'https://www.googleapis.com/oauth2/v3/certs';
const ISSUERS = new Set(['accounts.google.com', 'https://accounts.google.com']);

let cache: { url: string; keys: (JsonWebKey & { kid?: string })[]; until: number } | null = null;

async function signingKeys(url: string) {
  if (cache && cache.url === url && cache.until > Date.now()) return cache.keys;
  const r = await fetch(url);
  if (!r.ok) throw new Error(`google keys ${r.status}`);
  const { keys } = (await r.json()) as { keys: (JsonWebKey & { kid?: string })[] };
  const maxAge = Number(/max-age=(\d+)/.exec(r.headers.get('cache-control') || '')?.[1] || 3600);
  cache = { url, keys, until: Date.now() + maxAge * 1000 };
  return keys;
}

const b64urlBytes = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const b64urlJson = (s: string) => JSON.parse(new TextDecoder().decode(b64urlBytes(s)));

export class BadGoogleToken extends Error {}

export async function verifyGoogleIdToken(token: string, clientId: string, jwksUrl = GOOGLE_JWKS): Promise<{ sub: string; email: string | null }> {
  const parts = token.split('.');
  if (parts.length !== 3) throw new BadGoogleToken('malformed token');
  const [h, p, sig] = parts;
  let header, claims;
  try { header = b64urlJson(h); claims = b64urlJson(p); } catch { throw new BadGoogleToken('malformed token'); }
  if (header.alg !== 'RS256') throw new BadGoogleToken('unexpected algorithm');

  const jwk = (await signingKeys(jwksUrl)).find((k) => k.kid === header.kid);
  if (!jwk) throw new BadGoogleToken('unknown signing key');
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64urlBytes(sig), new TextEncoder().encode(`${h}.${p}`));
  if (!ok) throw new BadGoogleToken('bad signature');

  const now = Date.now() / 1000;
  if (!ISSUERS.has(claims.iss)) throw new BadGoogleToken('wrong issuer');
  if (claims.aud !== clientId) throw new BadGoogleToken('wrong audience');
  if (typeof claims.exp !== 'number' || claims.exp < now - 60) throw new BadGoogleToken('expired');
  if (typeof claims.sub !== 'string' || !claims.sub) throw new BadGoogleToken('no subject');
  return { sub: claims.sub, email: claims.email_verified && typeof claims.email === 'string' ? claims.email : null };
}
