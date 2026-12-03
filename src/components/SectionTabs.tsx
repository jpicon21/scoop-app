import type { Mode } from '../../shared/types';
import { MODES } from '../game/modes';
import type { Results } from '../lib/results';
import { plural } from '../../shared/format';

export function SectionTabs({ current, playing, results, onOpen }: {
  current: Mode; playing: Mode | null; results: Results; onOpen: (m: Mode) => void;
}) {
  return (
    <nav role="tablist" className="grid grid-cols-3 border-b border-ink">
      {MODES.map((m) => {
        const r = results[m.id], live = m.id === playing, done = r != null && !live, sel = m.id === current;
        return (
          <button
            key={m.id}
            role="tab"
            aria-selected={sel}
            onClick={() => !sel && onOpen(m.id)}
            className={`flex min-h-11 cursor-pointer flex-col gap-px border-r border-line px-2 pt-[9px] pb-2.5 text-left last:border-r-0 focus-visible:-outline-offset-3 md:px-3.5 md:py-3 ${sel ? 'bg-paper grain shadow-[inset_0_-3px_0_var(--color-ink)]' : ''}`}
          >
            <span className="font-sans text-[11px] font-semibold text-press md:text-xs">{m.sec}</span>
            <span className="font-serif text-base/[1.15] font-bold md:text-[22px]">{m.nm}</span>
            <span className={`font-sans text-xs md:text-[13px] ${done ? 'font-semibold text-ink' : 'text-mute'}`}>
              {live ? 'In progress' : done ? plural(r, 'page') : 'Unread'}
            </span>
          </button>
        );
      })}
    </nav>
  );
}
