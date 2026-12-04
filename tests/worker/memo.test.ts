// The Worker's in-memory read cache (worker/memo.ts).
import { describe, expect, it, vi } from 'vitest';
import { forget, memo } from '../../worker/memo';

describe('memo', () => {
  it('serves a value until its TTL runs out', async () => {
    vi.useFakeTimers();
    let reads = 0;
    const load = async () => ++reads;
    expect(await memo('t:a', 1000, load)).toBe(1);
    expect(await memo('t:a', 1000, load)).toBe(1);
    vi.advanceTimersByTime(1001);
    expect(await memo('t:a', 1000, load)).toBe(2);
    vi.useRealTimers();
  });

  it('shares one read between concurrent misses', async () => {
    let reads = 0;
    const load = () => new Promise<number>((r) => setTimeout(() => r(++reads), 5));
    expect(await Promise.all([memo('t:b', 1000, load), memo('t:b', 1000, load)])).toEqual([1, 1]);
  });

  it("doesn't keep a failed read", async () => {
    await expect(memo('t:c', 1000, () => Promise.reject(new Error('db down')))).rejects.toThrow('db down');
    expect(await memo('t:c', 1000, async () => 'ok')).toBe('ok');
  });

  it('forgets by prefix', async () => {
    await memo('t:d:1', 60_000, async () => 'old');
    forget('t:d:');
    expect(await memo('t:d:1', 60_000, async () => 'new')).toBe('new');
  });
});
