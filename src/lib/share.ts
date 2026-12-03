// Spoiler-free share text: everyone plays the same edition, so no questions or answers.
// Each right answer shows as ✅ with its news-tier icon and points; the miss is ❌.
import type { RunLog } from '../../shared/types';
import type { Mode } from '../../shared/types';
import { tierFor } from '../../shared/game';
import { plural } from '../../shared/format';
import { MODES, modeInfo } from '../game/modes';
import type { Logs, Results } from './results';

const today = () => new Date().toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
const link = () => location.origin;
const summary = (streak: number, points: number) => `🔥 Streak ${streak} · ${plural(points, 'pt')}`;

/** One line per answer: "✅ 🚨 48" or "❌". */
const answerLines = (log: RunLog) => log.entries.map((e) => (e.ok ? `✅ ${tierFor(e.pts).icon} ${e.pts}` : '❌'));
/** Compact single row for the edition share: "🚨48 📰12 ❌". */
const answerRow = (log: RunLog) => log.entries.map((e) => (e.ok ? `${tierFor(e.pts).icon}${e.pts}` : '❌')).join(' ');

export function sectionShareText(mode: Mode, pages: number, log: RunLog | null) {
  return [
    `Scoop · ${today()} · ${modeInfo(mode).nm}`,
    summary(log?.streak ?? pages, log?.points ?? 0),
    ...(log ? answerLines(log) : []),
    link(),
  ].join('\n');
}

export function editionShareText(results: Results, logs: Logs) {
  let pages = 0, points = 0;
  for (const m of MODES) { pages += results[m.id] ?? 0; points += logs[m.id]?.points ?? 0; }
  const lines = [`Scoop · ${today()} · Daily edition`, `📰 ${plural(pages, 'page')} turned · ${plural(points, 'pt')}`, ''];
  for (const m of MODES) {
    const log = logs[m.id], r = results[m.id];
    if (r == null) { lines.push(`${m.letter} · ${m.nm}: not played`); continue; }
    lines.push(`${m.letter} · ${m.nm}: ${summary(log?.streak ?? r, log?.points ?? 0)}`);
    if (log?.entries.length) lines.push(answerRow(log));
  }
  lines.push('', link());
  return lines.join('\n');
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
