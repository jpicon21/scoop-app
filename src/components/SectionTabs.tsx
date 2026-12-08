import type { Mode } from '../../shared/types';
import { deskLadder, rankFor } from '../../shared/game';
import type { Edition } from '../../shared/types';
import { MODES } from '../game/modes';
import type { Results } from '../lib/results';

/** The two games, each with today's level and a bar up through the levels. */
export function SectionTabs({ edition, current, results, points, onOpen }: {
  edition: Edition; current: Mode; results: Results; points: Record<Mode, number | null>; onOpen: (m: Mode) => void;
}) {
  return (
    <nav role="tablist" className="grid grid-cols-2 border-b border-ink">
      {MODES.map((m) => {
        const r = results[m.id], done = r != null, sel = m.id === current;
        const pts = points[m.id] ?? 0, ladder = deskLadder(m.id, edition), title = rankFor(pts, ladder);
        const top = ladder[0], i = ladder.indexOf(title);
        return (
          <button
            key={m.id}
            role="tab"
            aria-selected={sel}
            onClick={() => !sel && onOpen(m.id)}
            className={`@container flex min-h-11 cursor-pointer flex-col gap-px border-r border-line px-1.5 pt-2 pb-2.5 text-left last:border-r-0 focus-visible:-outline-offset-3 md:px-3 md:pt-2.5 md:pb-3 ${sel ? 'bg-field shadow-[inset_0_-4px_0_var(--color-press)]' : ''}`}
          >
            {/* the name; a filed section that isn't the open one shows its score at the right (the open one's is in red below) */}
            <span className="flex items-baseline justify-between gap-2">
              <span className="font-serif text-[13px]/[1.15] font-extrabold text-ink min-[380px]:text-[14px] sm:text-[15px] md:text-lg">{m.icon} {m.nm}</span>
              {done && !sel && <span className="shrink-0 font-sans text-[12px]/[1] font-bold text-press tabular-nums md:text-[13px]/[1]">{pts} pts</span>}
            </span>
            {/* desk level: notched bar (one notch per title) filled up to today's points */}
            <span className="mt-1 flex gap-[2px]" title={`${title.name}${title.note ? `, ${title.note}` : ''} · ${pts} pts`} aria-hidden>
              {ladder.slice().reverse().map((x, k, all) => {
                // the top notch fills across the top title's range, full at a perfect score
                const lo = x.min, hi = k < all.length - 1 ? all[k + 1].min : top.max != null && top.max > top.min ? top.max : top.min + 1;
                const f = Math.max(0, Math.min(1, (pts - lo) / (hi - lo)));
                return (
                  <i key={x.name} className="relative h-1 flex-1 overflow-hidden bg-line">
                    <i className={`absolute inset-y-0 left-0 ${ladder.length - 1 - k === i ? 'bg-press' : 'bg-ink'}`} style={{ width: `${f * 100}%` }} />
                  </i>
                );
              })}
            </span>
            {/* today's level and its job title, one line always: the size follows the tab's width (the longest, "Jameson – Editor-in-Chief", just fits) */}
            <span className={`font-sans text-[length:min(10px,8.5cqi)]/[1.25] tracking-[-.02em] whitespace-nowrap md:text-[length:min(12px,8.5cqi)] ${done ? 'font-semibold text-ink' : 'text-mute'}`}>
              {r == null ? 'Unread' : <>{title.name}{title.note && <> – <i className="font-normal">{title.note}</i></>}</>}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
