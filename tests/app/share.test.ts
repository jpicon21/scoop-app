// Share text (src/lib/share.ts): one section's, and every section played today at once.
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import type { RunLog } from '../../shared/types';
import { editionShareText, sectionShareText } from '../../src/lib/share';

const log = (mode: RunLog['mode'], points: number, streak: number, pts: number[]): RunLog => ({
  mode, points, streak, right: pts.filter(Boolean).length, bonus: 0, end: 'quit',
  entries: pts.map((p) => ({ q: 'q', a: 'a', ok: p > 0, pts: p, value: p, why: '', run: 0 })),
} as unknown as RunLog);

describe('share text', () => {
  beforeAll(() => { vi.stubGlobal('location', { origin: 'https://dailyscoop.app' }); vi.useFakeTimers({ now: new Date('2026-12-04T12:00:00Z') }); });
  afterAll(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

  it('the edition share is each section played, as its own share shows it, under the day\'s total', () => {
    const spike = log('spike', 85, 0, [50, 0, 35]), pulse = log('pulse', 10, 2, [5, 5, 0]);
    expect(editionShareText([{ mode: 'spike', log: spike }, { mode: 'pulse', log: pulse }], 95, 0)).toBe([
      'The Daily Scoop · Dec 4',
      "Today's edition · 95 pts",
      '',
      '🔭 Spike Watch · 85 pts',
      '🚨  ❌  📡',
      '',
      '💓 Pulse · 🔥 2 in a row · 10 pts',
      '',
      'https://dailyscoop.app',
    ].join('\n'));
    // the same lines a single section's share has
    expect(sectionShareText('spike', spike)).toContain('🔭 Spike Watch · 85 pts\n\n🚨  ❌  📡');
  });

  it('a Spike run with hints says how many were taken', () => {
    expect(sectionShareText('spike', { ...log('spike', 81, 0, [50, 35]), hints: 2 })).toContain('🔭 Spike Watch · 81 pts · 💡 2\n\n🚨  📡');
  });

  it('shows the Front Page bonus when every question was right', () => {
    expect(editionShareText([], 1352, 150).split('\n')[1]).toBe("Today's edition · 1352 pts · 🗞️ +150");
  });
});
