// The day's views from Wikimedia's hourly files (scripts/hourly.ts), for a night the day file is late.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { STITCH, hourlyUrls } from '../scripts/hourly';

describe('hourlyUrls', () => {
  it("runs from the day's 01:00 file to the next day's 00:00 file (a file is named for the end of its hour)", () => {
    const u = hourlyUrls('20261209');
    expect(u).toHaveLength(24);
    expect(u[0]).toBe('https://dumps.wikimedia.org/other/pageviews/2026/2026-12/pageviews-20261209-010000.gz');
    expect(u[22]).toMatch(/pageviews-20261209-230000\.gz$/);
    expect(u[23]).toMatch(/pageviews-20261210-000000\.gz$/);
  });

  it('crosses into the next month and year', () => {
    expect(hourlyUrls('20261231')[23]).toBe('https://dumps.wikimedia.org/other/pageviews/2027/2027-01/pageviews-20270101-000000.gz');
  });
});

describe('STITCH', () => {
  it('totals English Wikipedia (desktop and mobile) per title over the files, as day-file rows sorted by title', () => {
    const dir = mkdtempSync(join(tmpdir(), 'hourly-'));
    const file = (name: string, rows: string) => { const f = join(dir, name); writeFileSync(f, gzipSync(rows)); return f; };
    const a = file('a.gz', 'de Zebra 9 0\nen Zebra 2 0\nen.m Zebra 3 0\nen Apple_(fruit) 1 0\nen.d Zebra 50 0\nen  7 0\n');
    const b = file('b.gz', 'en.m Apple_(fruit) 4 0\nen Zebra 10 0\nen.m.b Apple_(fruit) 99 0\n');
    const r = spawnSync('bash', ['-o', 'pipefail', '-c', STITCH, 'stitch', a, b], { encoding: 'utf8' });
    expect(r.status).toBe(0);
    expect(r.stdout).toBe('en.wikipedia Apple_(fruit) null all 5 -\nen.wikipedia Zebra null all 15 -\n');
  });
});
