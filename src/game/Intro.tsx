import { useEffect, useRef, useState, type ReactNode } from 'react';
import type { Mode } from '../../shared/types';
import { Button, InfoIcon, Kicker } from '../components/ui';
import { ScoringKey } from '../components/Overview';
import { Example } from './Example';
import { RULES, modeInfo } from './modes';

/** Body text that isn't there: grey bars filling whatever room there is. */
const Greek = ({ grow = 1, short }: { grow?: number; short?: boolean }) => <i aria-hidden className={`greek ${short ? 'greek-short' : ''}`} style={{ flexGrow: grow }} />;

/** Where on its line a piece of real text sits; the rest of the line is bars. Varied, so it reads as running text. */
const PLACES: [number, number][] = [[0, 1], [2, 1], [1, 3], [0, 2], [3, 1]];

/** One line of the story with real text in it: bars, the text, bars. */
function Line({ at, children }: { at: number; children: ReactNode }) {
  const [before, after] = PLACES[at % PLACES.length];
  return (
    <div className="story-line">
      {before > 0 && <i aria-hidden className="story-bar" style={{ flexGrow: before }} />}
      <span className="story-text">{children}</span>
      {after > 0 && <i aria-hidden className="story-bar" style={{ flexGrow: after }} />}
    </div>
  );
}

/** What answers are worth in this game, as a pop-up: close it with ×, Esc or a tap outside. */
function Scoring({ mode, onClose }: { mode: Mode; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) dialog.current?.close(); }} // a tap outside the card
      aria-labelledby="scoring-title"
      className="m-auto max-h-[92dvh] w-[min(94vw,400px)] overflow-y-auto border border-ink bg-paper grain p-4 text-ink outline outline-offset-3 outline-ink backdrop:bg-ink/55 md:p-6"
    >
      <div className="mb-3 flex items-start justify-between gap-3">
        <div>
          <Kicker>{modeInfo(mode).icon} {modeInfo(mode).nm}</Kicker>
          <h2 id="scoring-title" className="m-0 mt-0.5 font-serif text-[clamp(22px,5.4vw,28px)]/[1.1] font-extrabold">Scoring</h2>
        </div>
        <button type="button" onClick={() => dialog.current?.close()} aria-label="Close" className="-mt-2 -mr-2 grid size-10 shrink-0 cursor-pointer place-items-center font-sans text-[28px] leading-none hover:text-press">×</button>
      </div>
      <ScoringKey mode={mode} big title="Points for each answer" />
    </dialog>
  );
}

/**
 * A section's how-to, set as one newspaper story filling the page: its headline in a double-ruled box, 
 * with an ⓘ beside it that opens the game's scoring, then body text that isn't there (grey
 * bars, as on the share video's pages) with the rules, and "See an example", running in among the bars as part of
 * the text. "Let's play" stands alone at the foot.
 */
export function Intro({ mode, onStart }: { mode: Mode; onStart: () => void }) {
  const R = RULES[mode];
  const [example, setExample] = useState(false);
  const [scoring, setScoring] = useState(false);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <section className="story">
        <div className="story-head">
          <h2 className="story-title">{R.h}</h2>
          <button type="button" className="story-info" aria-label="How scoring works" onClick={() => setScoring(true)}>
            <InfoIcon />
          </button>
        </div>
        <Greek grow={2} />
        {R.points.map((s, i) => (
          <div key={s} className="contents">
            <Line at={i}>{s}</Line>
            <Greek grow={i % 2 ? 3 : 2} short={i % 2 === 1} />
          </div>
        ))}
        <Line at={R.points.length}>
          <button type="button" className="story-link" onClick={() => setExample(true)}>See an example</button>
        </Line>
        <Greek grow={2} short />
      </section>
      <div className="pt-3 pb-1"><Button tone="primary" wide className="md:max-w-80" onClick={onStart}>Let's play →</Button></div>
      {scoring && <Scoring mode={mode} onClose={() => setScoring(false)} />}
      {example && <Example mode={mode} onPlay={onStart} onClose={() => setExample(false)} />}
    </div>
  );
}
