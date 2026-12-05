// Twitch for What's Hot (worker/twitch.ts): the hourly snapshot of live channels, and the day's snapshots for the nightly job.
import { describe, expect, it } from 'vitest';
import { addStreams, twitchDay, type TwitchLive } from '../../worker/twitch';
import type { Env } from '../../worker/http';

// Workers add timingSafeEqual to crypto.subtle; Node doesn't, so the tests bring a plain one.
const subtle = crypto.subtle as SubtleCrypto & { timingSafeEqual?: SubtleCrypto['timingSafeEqual'] };
subtle.timingSafeEqual ??= (a, b) => {
  const bytes = (v: ArrayBuffer | ArrayBufferView) => (ArrayBuffer.isView(v) ? new Uint8Array(v.buffer, v.byteOffset, v.byteLength) : new Uint8Array(v));
  const x = bytes(a), y = bytes(b);
  return x.length === y.length && x.every((v, i) => v === y[i]);
};

describe('the hourly snapshot', () => {
  it('keeps each channel once, at its first (highest) place', () => {
    const live: TwitchLive[] = [], seen = new Set<string>();
    addStreams({ data: [{ user_login: 'kaicenat', user_name: 'KaiCenat', viewer_count: 90000 }, { user_login: 'xqc', user_name: 'xQc', viewer_count: 50000 }] }, live, seen);
    addStreams({ data: [{ user_login: 'xqc', user_name: 'xQc', viewer_count: 49000 }, { user_login: 'hanryang1125', user_name: '풍월량', viewer_count: 9000 }] }, live, seen);
    addStreams({}, live, seen); // an empty page
    expect(live).toEqual([['kaicenat', 'KaiCenat', 90000], ['xqc', 'xQc', 50000], ['hanryang1125', '풍월량', 9000]]);
  });

  it("sends the nightly job a day's snapshots, as stored, and only with the admin token", async () => {
    let bound: unknown[] = [];
    const DB = { prepare: () => ({ bind: (...a: unknown[]) => { bound = a; return { all: async () => ({ results: [{ at: '2026-12-03T05:15Z', data: '[["xqc","xQc",50000]]' }] }) }; } }) };
    const env = { DB, ADMIN_TOKEN: 'secret' } as unknown as Env;
    const req = (auth?: string) => new Request('https://x/api/admin/twitch/2026-12-03', { headers: auth ? { authorization: auth } : {} });
    expect((await twitchDay(req(), env, '2026-12-03')).status).toBe(401);
    expect((await twitchDay(req('Bearer secret'), env, 'yesterday')).status).toBe(400);
    const r = await twitchDay(req('Bearer secret'), env, '2026-12-03');
    expect(bound).toEqual(['2026-12-03', '2026-12-04']);
    expect(await r.json()).toEqual({ snaps: [{ at: '2026-12-03T05:15Z', live: [['xqc', 'xQc', 50000]] }] });
  });
});
