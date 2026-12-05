// The day switches at 3:15 AM Eastern (shared/day.ts), whatever time the edition was built.
import { describe, expect, it } from 'vitest';
import { nextRelease, releaseAt, releasedDate } from '../shared/day';

describe('the day switches at 3:15 AM Eastern', () => {
  it('opens each edition at 3:15 AM Eastern the next day, daylight saving included', () => {
    expect(new Date(releaseAt('2026-12-04')).toISOString()).toBe('2026-12-05T08:15:00.000Z'); // EST
    expect(new Date(releaseAt('2026-07-04')).toISOString()).toBe('2026-07-05T07:15:00.000Z'); // EDT
    expect(new Date(releaseAt('2026-03-07')).toISOString()).toBe('2026-03-08T07:15:00.000Z'); // the night clocks go forward
    expect(new Date(releaseAt('2026-10-31')).toISOString()).toBe('2026-11-01T08:15:00.000Z'); // and back: 3:15 is already standard time
  });
  it('serves the newest edition that is out', () => {
    expect(releasedDate(Date.parse('2026-12-05T05:30:00Z'))).toBe('2026-12-03'); // 12:30 AM Eastern: still yesterday's day
    expect(releasedDate(Date.parse('2026-12-05T08:14:59Z'))).toBe('2026-12-03');
    expect(releasedDate(Date.parse('2026-12-05T08:15:00Z'))).toBe('2026-12-04'); // 3:15 AM Eastern
    expect(releasedDate(Date.parse('2026-12-05T23:00:00Z'))).toBe('2026-12-04');
    expect(new Date(nextRelease(Date.parse('2026-12-05T05:30:00Z'))).toISOString()).toBe('2026-12-05T08:15:00.000Z');
    expect(new Date(nextRelease(Date.parse('2026-12-05T09:00:00Z'))).toISOString()).toBe('2026-12-06T08:15:00.000Z');
  });
});
