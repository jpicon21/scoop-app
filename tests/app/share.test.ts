// Share text (src/lib/share.ts): one section's, and every section played today at once.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RunLog } from '../../shared/types';
import { editionShareText, sectionShareText } from '../../src/lib/share';

const log = (mode: RunLog['mode'], points: number, streak: number, pts: number[]): RunLog => ({
  mode, points, streak, right: pts.filter(Boolean).length, bonus: 0, end: 'quit',
  entries: pts.map((p) => ({ q: 'q', a: 'a', ok: p > 0, pts: p, value: p, why: '', run: 0 })),
} as unknown as RunLog);

describe('share text', () => {
  beforeAll(() => { vi.stubGlobal('location', { origin: 'https://dailyscoop.app' }); });
  afterAll(() => { vi.unstubAllGlobals(); });

  it('the edition share is the masthead, the total, then each section played, as its own share shows it', () => {
    const spike = log('spike', 85, 0, [50, 0, 35]), pulse = log('pulse', 10, 2, [5, 5, 0]);
    expect(editionShareText('2026-12-05', [{ mode: 'spike', log: spike }, { mode: 'pulse', log: pulse }], 95, 0)).toBe([
      'The Daily Scoop. Vol. I, No. 3',
      'Total Score · 95 pts',
      '',
      'Spike Watch · 85 pts',
      '🚨  ❌  📡',
      '',
      'Pulse · 🔥 2 in a row · 10 pts',
      '',
      'https://dailyscoop.app',
    ].join('\n'));
    // the same lines a single section's share has
    expect(sectionShareText('2026-12-05', 'spike', spike)).toBe('The Daily Scoop. Vol. I, No. 3\nSpike Watch · 85 pts\n\n🚨  ❌  📡\n\nhttps://dailyscoop.app');
  });

  it('a Spike run with hints says how many were taken', () => {
    expect(sectionShareText('2026-12-05', 'spike', { ...log('spike', 81, 0, [50, 35]), hints: 2 })).toContain('Spike Watch · 81 pts · 💡 2\n\n🚨  📡');
  });

  it('shows the Front Page bonus when every question was right', () => {
    expect(editionShareText('2026-12-05', [], 1352, 150).split('\n')[1]).toBe('Total Score · 1352 pts · 🗞️ +150');
  });
});
