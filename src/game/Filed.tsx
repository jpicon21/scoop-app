import type { Mode, RunLog } from '../../shared/types';
import { plural } from '../../shared/format';
import { tierFor } from '../../shared/game';
import { Button, Headline, Kicker } from '../components/ui';
import { ShareCard } from '../components/ShareCard';
import { sectionShareText } from '../lib/share';
import { modeInfo } from './modes';

export function Filed({ mode, pages, log, miss, next, onNext }: {
  mode: Mode; pages: number; log: RunLog | null; miss: string | null; next: Mode | null; onNext: (m: Mode) => void;
}) {
  const md = modeInfo(mode);
  return (
    <>
      <Kicker>{md.sec}: {md.nm}</Kicker>
      <Headline>{pages === 0 ? 'Spiked on page one' : `You turned ${plural(pages, 'page')}`}</Headline>
      <div className="border-t border-ink pt-4 [&_p]:mt-0 [&_p]:mb-3.5 [&_p]:max-w-[60ch]">
        {miss && <p className="text-mute">{miss}</p>}
        <p className="first-letter:float-left first-letter:pt-1.5 first-letter:pr-2 first-letter:font-display first-letter:text-[50px]/[.8] first-letter:font-black">
          That's your run for today{log ? `: a streak of ${log.streak} for ${plural(log.points, 'point')}` : ''}. A new edition comes out tomorrow with fresh numbers.
        </p>
        {log && log.entries.length > 0 && (
          <p className="flex flex-wrap gap-1.5 font-sans text-sm" aria-label="Your answers">
            {log.entries.map((e, i) => (
              <span key={i} title={e.ok ? `${tierFor(e.pts).name}: ${e.pts} points` : 'Miss'} className={`border px-2 py-0.5 ${e.ok ? 'border-line bg-field' : 'border-press text-press'}`}>
                {e.ok ? `${tierFor(e.pts).icon} ${e.pts}` : '❌'}
              </span>
            ))}
          </p>
        )}
        {next && <Button tone="primary" wide className="mb-5 md:max-w-80" onClick={() => onNext(next)}>Read {modeInfo(next).nm}</Button>}
        <ShareCard title={`Share ${md.nm}`} note="Spoiler-free: your streak and points, no answers." text={sectionShareText(mode, pages, log)} />
      </div>
    </>
  );
}
