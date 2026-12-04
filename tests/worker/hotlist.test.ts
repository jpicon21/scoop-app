// GET /api/hot/list (worker/hot.ts): a deep edition's whole category, for the app to search.
import { describe, expect, it } from 'vitest';
import { hotList } from '../../worker/hot';
import { hotKeyBuckets, listFromBuckets, prepHot } from '../../shared/game';
import type { Env } from '../../worker/http';

const ranked = prepHot({ film: [{ n: 'Oppenheimer', v: 900, a: ['Oppie'] }, { n: 'Barbie', v: 800 }, { n: 'Wicked', v: 700 }] }).film;
const rows = Object.entries(hotKeyBuckets(ranked)).map(([b, keys]) => ({ b, data: JSON.stringify(keys) }));
/** A D1 stand-in that serves `rows` for 2026-12-03's films and counts reads. */
function env() {
  let reads = 0;
  const DB = {
    prepare: () => ({ bind: (date: string, cat: string) => ({ all: async () => { reads++; return { results: date === '2026-12-03' && cat === 'film' ? rows : [] }; } }) }),
  };
  return { env: { DB } as unknown as Env, reads: () => reads };
}
const get = (e: Env, q: string) => hotList(new URL(`https://x/api/hot/list?${q}`), e);

describe('/api/hot/list', () => {
  it("sends the category's buckets, which rebuild the ranked list with every key", async () => {
    const { env: e } = env();
    const r = await get(e, 'date=2026-12-03&cat=film');
    expect(r.status).toBe(200);
    expect(r.headers.get('cache-control')).toContain('max-age');
    const list = listFromBuckets(await r.json());
    expect(list.map((x) => [x.n, x.rank])).toEqual([['Oppenheimer', 1], ['Barbie', 2], ['Wicked', 3]]);
    expect(list[0].keys.sort()).toEqual(['oppenheimer', 'oppie']);
  });

  it('reads the database once per list, then serves it from memory', async () => {
    const { env: e, reads } = env();
    await get(e, 'date=2026-12-03&cat=film&x=1');
    await get(e, 'date=2026-12-03&cat=film&x=2');
    expect(reads()).toBeLessThanOrEqual(1);
  });

  it('404s a day or category it has no list for, and 400s a bad request', async () => {
    const { env: e } = env();
    expect((await get(e, 'date=2026-12-03&cat=tv')).status).toBe(404);
    expect((await get(e, 'date=yesterday&cat=film')).status).toBe(400);
    expect((await get(e, 'date=2026-12-03&cat=../x')).status).toBe(400);
  });
});
