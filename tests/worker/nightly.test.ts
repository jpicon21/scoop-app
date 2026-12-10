// The night's schedule is in Eastern time (worker/nightly.ts): the cron reads the hour there, daylight saving included.
import { describe, expect, it } from 'vitest';
import { easternHour } from '../../worker/nightly';

describe('easternHour', () => {
  it('is UTC-5 in winter and UTC-4 in summer', () => {
    expect(easternHour(new Date('2026-12-05T05:15:00Z'))).toBe(0); // the full job's first try
    expect(easternHour(new Date('2026-12-05T06:15:00Z'))).toBe(1); // again
    expect(easternHour(new Date('2026-12-05T07:15:00Z'))).toBe(2); // the try that takes the hourly files, if the day file is still late
    expect(easternHour(new Date('2026-07-05T06:15:00Z'))).toBe(2);
    expect(easternHour(new Date('2026-07-05T05:15:00Z'))).toBe(1);
    expect(easternHour(new Date('2026-07-05T04:15:00Z'))).toBe(0); // 12:15 AM in summer too: the first try follows Eastern time
  });
});
