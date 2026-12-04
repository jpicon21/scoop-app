// Per-IP API limits (worker/http.ts rateLimited): which limit a request counts against, and the 429.
import { describe, expect, it } from 'vitest';
import { rateLimited, type Env } from '../../worker/http';

/** A limiter that records the keys it saw and allows `allow` calls. */
const limiter = (allow = Infinity) => {
  const keys: string[] = [];
  return { keys, limit: async ({ key }: { key: string }) => ({ success: keys.push(key) <= allow }) } as unknown as RateLimit & { keys: string[] };
};
const env = (over: Partial<Env> = {}) => ({ SIGNUP_LIMIT: limiter(), WRITE_LIMIT: limiter(), READ_LIMIT: limiter(), ...over }) as unknown as Env & Record<'SIGNUP_LIMIT' | 'WRITE_LIMIT' | 'READ_LIMIT', RateLimit & { keys: string[] }>;
const req = (method: string, ip = '1.2.3.4') => new Request('https://x.test/', { method, headers: { 'cf-connecting-ip': ip } });

describe('rateLimited', () => {
  it('counts each kind of request against its own limit, by IP', async () => {
    const e = env();
    await rateLimited(req('GET'), e, '/api/hot/check');
    await rateLimited(req('POST'), e, '/api/players');
    await rateLimited(req('PATCH'), e, '/api/me');
    await rateLimited(req('POST'), e, '/api/auth/pin');
    await rateLimited(req('POST'), e, '/api/runs');
    await rateLimited(req('PUT'), e, '/api/me/pin');
    expect(e.READ_LIMIT.keys).toEqual(['1.2.3.4']);
    expect(e.SIGNUP_LIMIT.keys).toEqual(['1.2.3.4', '1.2.3.4', '1.2.3.4']);
    expect(e.WRITE_LIMIT.keys).toEqual(['1.2.3.4', '1.2.3.4']);
  });

  it("doesn't limit the nightly job's admin routes or the site's files", async () => {
    const e = env();
    expect(await rateLimited(req('PUT'), e, '/api/admin/hot/2026-12-03/actor')).toBeNull();
    expect(await rateLimited(req('GET'), e, '/assets/index.js')).toBeNull();
    expect(e.READ_LIMIT.keys.length + e.WRITE_LIMIT.keys.length).toBe(0);
  });

  it('answers 429 once over the limit', async () => {
    const e = env({ SIGNUP_LIMIT: limiter(1) });
    expect(await rateLimited(req('POST'), e, '/api/players')).toBeNull();
    const r = await rateLimited(req('POST'), e, '/api/players');
    expect(r?.status).toBe(429);
    expect(r?.headers.get('retry-after')).toBe('60');
  });

  it('lets everything through when the limits aren\'t configured', async () => {
    expect(await rateLimited(req('POST'), {} as Env, '/api/players')).toBeNull();
  });
});
