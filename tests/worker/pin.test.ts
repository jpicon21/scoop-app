// Sign-in PINs: which PINs are allowed (shared/types.ts pinProblem) and how they're stored (worker/pin.ts).
import { describe, expect, it } from 'vitest';
import { pinProblem } from '../../shared/types';
import { lockLeft, pinHash, pinMatches } from '../../worker/pin';

// Workers add timingSafeEqual to crypto.subtle; Node doesn't, so the tests bring a plain one.
const subtle = crypto.subtle as SubtleCrypto & { timingSafeEqual?: SubtleCrypto['timingSafeEqual'] };
subtle.timingSafeEqual ??= (a, b) => {
  const bytes = (v: ArrayBuffer | ArrayBufferView) => (ArrayBuffer.isView(v) ? new Uint8Array(v.buffer, v.byteOffset, v.byteLength) : new Uint8Array(v));
  const x = bytes(a), y = bytes(b);
  return x.length === y.length && x.every((v, i) => v === y[i]);
};

describe('pinProblem', () => {
  it('takes 6 digits', () => {
    expect(pinProblem('258036')).toBeNull();
    expect(pinProblem('135790')).toBeNull();
    expect(pinProblem('12345')).toMatch(/6 digits/);
    expect(pinProblem('12345a')).toMatch(/6 digits/);
    expect(pinProblem('1234567')).toMatch(/6 digits/);
  });

  it('turns away the easiest guesses', () => {
    for (const p of ['000000', '777777', '123456', '345678', '654321', '987654']) expect(pinProblem(p), p).toMatch(/easy/);
    expect(pinProblem('123457')).toBeNull();
  });
});

describe('pinHash', () => {
  it("is the same for the same player and PIN, and doesn't contain the PIN", async () => {
    const h = await pinHash('pepper', 'player-1', '258036');
    expect(h).toMatch(/^[0-9a-f]{64}$/);
    expect(await pinHash('pepper', 'player-1', '258036')).toBe(h);
    expect(h).not.toContain('258036');
  });

  it('differs per player and per secret, so one hash says nothing about another', async () => {
    const h = await pinHash('pepper', 'player-1', '258036');
    expect(await pinHash('pepper', 'player-2', '258036')).not.toBe(h);
    expect(await pinHash('other', 'player-1', '258036')).not.toBe(h);
  });

  it('checks a PIN against the stored hash', async () => {
    const h = await pinHash('pepper', 'player-1', '258036');
    expect(await pinMatches('pepper', 'player-1', '258036', h)).toBe(true);
    expect(await pinMatches('pepper', 'player-1', '258037', h)).toBe(false);
    expect(await pinMatches('pepper', 'player-2', '258036', h)).toBe(false);
  });
});

describe('lockLeft', () => {
  const now = Date.parse('2026-12-04T12:00:00Z');
  it('says how long a lock has left', () => {
    expect(lockLeft('2026-12-04 12:15:00', now)).toBe('15 minutes');
    expect(lockLeft('2026-12-04 12:00:20', now)).toBe('1 minute');
    expect(lockLeft('2026-12-04 14:00:00', now)).toBe('2 hours');
  });
});
