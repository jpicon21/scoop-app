// One site address (worker/http.ts canonicalRedirect): pages on workers.dev or www. move to SITE_URL; the API doesn't.
import { describe, expect, it } from 'vitest';
import { canonicalRedirect, type Env } from '../../worker/http';

const env = { SITE_URL: 'https://dailyscoop.app' } as Env;
const go = (href: string, method = 'GET', e = env) => canonicalRedirect(new Request(href, { method }), new URL(href), e);

describe('canonicalRedirect', () => {
  it('sends pages on the old address and on www. to the site, keeping the path and query', () => {
    for (const from of ['https://scoop.imortle-inc.workers.dev/leaderboard?board=hot', 'https://www.dailyscoop.app/leaderboard?board=hot']) {
      const r = go(from);
      expect(r?.status).toBe(301);
      expect(r?.headers.get('location')).toBe('https://dailyscoop.app/leaderboard?board=hot');
    }
  });

  it('leaves the site itself, local dev and the API alone', () => {
    expect(go('https://dailyscoop.app/')).toBeNull();
    expect(go('http://127.0.0.1:5173/')).toBeNull();
    expect(go('http://localhost:4173/account')).toBeNull();
    expect(go('https://scoop.imortle-inc.workers.dev/api/edition')).toBeNull();
    expect(go('https://scoop.imortle-inc.workers.dev/api/admin/edition/2026-12-04', 'PUT')).toBeNull();
  });

  it("gives Google's ad crawlers the page itself on www. (AdSense's review reads a redirect there as the site being down)", () => {
    const as = (ua: string, href: string) => canonicalRedirect(new Request(href, { headers: { 'user-agent': ua } }), new URL(href), env);
    for (const ua of ['Mediapartners-Google', 'AdsBot-Google (+http://www.google.com/adsbot.html)', 'Google-Display-Ads-Bot']) {
      expect(as(ua, 'https://www.dailyscoop.app/')).toBeNull();
      expect(as(ua, 'https://www.dailyscoop.app/ads.txt')).toBeNull();
      expect(as(ua, 'https://scoop.imortle-inc.workers.dev/')?.status).toBe(301); // the old address still moves
    }
    // everyone else, Google's search crawler included, still moves to the one address
    expect(as('Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)', 'https://www.dailyscoop.app/')?.status).toBe(301);
    expect(as('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) Safari/604.1', 'https://www.dailyscoop.app/')?.status).toBe(301);
  });

  it('does nothing without SITE_URL', () => {
    expect(go('https://scoop.imortle-inc.workers.dev/', 'GET', {} as Env)).toBeNull();
  });
});
