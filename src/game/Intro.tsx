import { useState, type ReactNode } from 'react';
import type { Mode } from '../../shared/types';
import { Button } from '../components/ui';
import { Example } from './Example';
import { RULES } from './modes';

/** Body text that isn't there: grey bars filling whatever room there is. */
const Greek = ({ grow = 1, short }: { grow?: number; short?: boolean }) => <i aria-hidden className={`greek ${short ? 'greek-short' : ''}`} style={{ flexGrow: grow }} />;

/** Where on its line a piece of real text sits; the rest of the line is bars. Varied, so it reads as running text. */
const PLACES: [number, number][] = [[0, 1], [2, 1], [1, 3], [0, 2], [3, 1]];

/** One line of the story with real text in it: bars, the text, bars. It starts as bars and turns into type. */
function Line({ at, delay, children }: { at: number; delay: number; children: ReactNode }) {
  const [before, after] = PLACES[at % PLACES.length];
  return (
    <div className="story-line">
      {before > 0 && <i aria-hidden className="story-bar" style={{ flexGrow: before }} />}
      <span className="story-text" style={{ animationDelay: `${delay}s` }}>{children}</span>
      {after > 0 && <i aria-hidden className="story-bar" style={{ flexGrow: after }} />}
    </div>
  );
}

/**
 * A section's how-to, set as one newspaper story filling the page: its headline in a grey box, then body text that isn't there (grey
 * bars, as on the share video's pages) with the rules, and "See an example", running in among the bars as part of
 * the text. Each starts as bars and turns into type, one after another. "Let's play" stands alone at the foot.
 */
export function Intro({ mode, onStart }: { mode: Mode; onStart: () => void }) {
  const R = RULES[mode];
  const [example, setExample] = useState(false);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* keyed by section, so the rules print again when the other section is opened */}
      <section key={mode} className="story">
        <h2 className="story-head">{R.h}</h2>
        <Greek grow={2} />
        {R.points.map((s, i) => (
          <div key={s} className="contents">
            <Line at={i} delay={0.3 + i * 0.4}>{s}</Line>
            <Greek grow={i % 2 ? 3 : 2} short={i % 2 === 1} />
          </div>
        ))}
        <Line at={R.points.length} delay={0.3 + R.points.length * 0.4}>
          <button type="button" className="story-link" onClick={() => setExample(true)}>See an example</button>
        </Line>
        <Greek grow={2} short />
      </section>
      <div className="pt-3 pb-1"><Button tone="primary" wide className="md:max-w-80" onClick={onStart}>Let's play →</Button></div>
      {example && <Example mode={mode} onPlay={onStart} onClose={() => setExample(false)} />}
    </div>
  );
}
