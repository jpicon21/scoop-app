// Spoiler-free share text: everyone plays the same edition, so no questions or answers.
// What's Hot and Spike show one icon per question (❌ for a miss); Pulse shows its streak.
import type { RunLog } from '../../shared/types';
import type { Mode } from '../../shared/types';
import { hasStreak, tierFor } from '../../shared/game';
import { plural } from '../../shared/format';
import { modeInfo } from '../game/modes';

const today = () => new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const link = () => location.origin;

/** "What's Hot · 105 pts" or "Pulse · 🔥 2 in a row · 10 pts". */
const sectionLine = (mode: Mode, log: RunLog | null) =>
  [modeInfo(mode).nm, hasStreak(mode) ? `🔥 ${log?.streak ?? 0} in a row` : null, plural(log?.points ?? 0, 'pt')].filter(Boolean).join(' · ');

/** One icon per question, ❌ for a miss: "📡  ❌  📡". None for Pulse, whose streak says it. */
const answerRow = (mode: Mode, log: RunLog | null) =>
  !hasStreak(mode) && log?.entries.length ? log.entries.map((e) => (e.ok ? tierFor(e.pts).icon : '❌')).join('  ') : null;

export function sectionShareText(mode: Mode, log: RunLog | null) {
  const row = answerRow(mode, log);
  return [`The Daily Scoop · ${today()}`, sectionLine(mode, log), '', ...(row ? [row, ''] : []), link()].join('\n');
}

/** Native share sheet where there is one (phones), clipboard otherwise. */
export async function shareText(text: string): Promise<'shared' | 'copied' | 'cancelled' | 'failed'> {
  if (navigator.share && matchMedia('(pointer: coarse)').matches) {
    try { await navigator.share({ text }); return 'shared'; } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled';
    }
  }
  try { await navigator.clipboard.writeText(text); return 'copied'; } catch { return 'failed'; }
}
