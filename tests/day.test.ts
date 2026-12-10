// The day switches at 3:30 AM Eastern (shared/day.ts), whatever time the edition was built.
import { describe, expect, it } from 'vitest';
import { dayMissing, nextRelease, releaseAt, releasedDate } from '../shared/day';

describe('the day switches at 3:30 AM Eastern', () => {
  it('opens each edition at 3:30 AM Eastern the next day, daylight saving included', () => {
    expect(new Date(releaseAt('2026-12-04')).toISOString()).toBe('2026-12-05T08:30:00.000Z'); // EST
    expect(new Date(releaseAt('2026-07-04')).toISOString()).toBe('2026-07-05T07:30:00.000Z'); // EDT
    expect(new Date(releaseAt('2026-03-07')).toISOString()).toBe('2026-03-08T07:30:00.000Z'); // the night clocks go forward
    expect(new Date(releaseAt('2026-10-31')).toISOString()).toBe('2026-11-01T08:30:00.000Z'); // and back: 3:30 is already standard time
  });
  it('serves the newest edition that is out', () => {
    expect(releasedDate(Date.parse('2026-12-05T05:30:00Z'))).toBe('2026-12-03'); // 12:30 AM Eastern: still yesterday's day
    expect(releasedDate(Date.parse('2026-12-05T08:29:59Z'))).toBe('2026-12-03');
    expect(releasedDate(Date.parse('2026-12-05T08:30:00Z'))).toBe('2026-12-04'); // 3:30 AM Eastern
    expect(releasedDate(Date.parse('2026-12-05T23:00:00Z'))).toBe('2026-12-04');
    expect(new Date(nextRelease(Date.parse('2026-12-05T05:30:00Z'))).toISOString()).toBe('2026-12-05T08:30:00.000Z');
    expect(new Date(nextRelease(Date.parse('2026-12-05T09:00:00Z'))).toISOString()).toBe('2026-12-06T08:30:00.000Z');
  });
  it('knows a day without an edition: the newest one is older than the day that is live', () => {
    const now = Date.parse('2026-12-10T09:00:00Z'); // 4 AM Eastern on Dec 10: Dec 9's edition should be out
    expect(dayMissing('2026-12-08', now)).toBe(true);
    expect(dayMissing('2026-12-09', now)).toBe(false);
    expect(dayMissing('2026-12-08', Date.parse('2026-12-10T08:29:00Z'))).toBe(false); // before the switch, Dec 8 is still the day
  });
});
