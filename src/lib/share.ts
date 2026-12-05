// Spoiler-free share text: everyone plays the same edition, so no questions or answers.
// What's Hot and Spike show one icon per question (❌ for a miss); Pulse shows its streak.
// One section at a time (sectionShareText), or every section played today at once (editionShareText).
import type { RunLog } from '../../shared/types';
import type { Mode } from '../../shared/types';
import { hasStreak, tierFor } from '../../shared/game';
import { plural } from '../../shared/format';
import { modeInfo } from '../game/modes';

const today = () => new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const link = () => location.origin;

/** "🔥 What's Hot · 105 pts", "💓 Pulse · 🔥 2 in a row · 10 pts" or "🔎 Spike Watch · 96 pts · 💡 2" (hints taken). */
const sectionLine = (mode: Mode, log: RunLog | null) =>
  [`${modeInfo(mode).icon} ${modeInfo(mode).nm}`, hasStreak(mode) ? `🔥 ${log?.streak ?? 0} in a row` : null, plural(log?.points ?? 0, 'pt'), log?.hints ? `💡 ${log.hints}` : null].filter(Boolean).join(' · ');

/** One icon per question, ❌ for a miss: "📡  ❌  📡". None for Pulse, whose streak says it. */
const answerRow = (mode: Mode, log: RunLog | null) =>
  !hasStreak(mode) && log?.entries.length ? log.entries.map((e) => (e.ok ? tierFor(e.pts).icon : '❌')).join('  ') : null;

export function sectionShareText(mode: Mode, log: RunLog | null) {
  const row = answerRow(mode, log);
  return [`The Daily Scoop · ${today()}`, sectionLine(mode, log), '', ...(row ? [row, ''] : []), link()].join('\n');
}

/**
 * Every section played today in one share, each as its own share shows it (name and points, then its icons),
 * under the edition's total: a quicker way than sharing them one by one.
 */
export function editionShareText(played: { mode: Mode; log: RunLog | null }[], points: number, bonus: number) {
  const total = ["Today's edition", plural(points, 'pt'), bonus ? `🗞️ +${bonus}` : null].filter(Boolean).join(' · ');
  const sections = played.flatMap(({ mode, log }) => {
    const row = answerRow(mode, log);
    return [sectionLine(mode, log), ...(row ? [row] : []), ''];
  });
  return [`The Daily Scoop · ${today()}`, total, '', ...sections, link()].join('\n');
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
