import { useState } from 'react';
import type { Mode } from '../../shared/types';
import { Button, Headline } from '../components/ui';
import { Example } from './Example';
import { RULES } from './modes';

/** A run of body text that isn't there: grey bars filling whatever room the column has. */
const Greek = ({ grow = 1, short }: { grow?: number; short?: boolean }) => <i aria-hidden className={`greek ${short ? 'greek-short' : ''}`} style={{ flexGrow: grow }} />;

/**
 * A section's how-to, set like a newspaper story: the headline, then two columns of body text that isn't there
 * (grey bars, as on the share video's pages), with the rules printed in among them where bars would be. Each rule
 * starts as bars and turns into type, one after another. "See an example" (one question worked through, in a
 * pop-up) and "Let's play" at the foot.
 */
export function Intro({ mode, onStart }: { mode: Mode; onStart: () => void }) {
  const R = RULES[mode];
  const [example, setExample] = useState(false);
  const half = Math.ceil(R.points.length / 2);
  const columns = [R.points.slice(0, half), R.points.slice(half)];
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Headline>{R.h}</Headline>
      {/* keyed by section, so the rules print again when the other section is opened */}
      <div key={mode} className="story">
        {columns.map((rules, c) => (
          <div key={c} className="story-col">
            {/* the second column opens with a picture box, so the two don't mirror each other */}
            {c === 1 && <i aria-hidden className="story-pic" />}
            <Greek grow={c === 0 ? 2 : 1} />
            {rules.map((s, i) => (
              <div key={s} className="contents">
                <p className="story-rule" style={{ animationDelay: `${0.35 + (c * half + i) * 0.45}s` }}>{s}</p>
                <Greek grow={i === rules.length - 1 ? 3 : 2} short={i === rules.length - 1} />
              </div>
            ))}
          </div>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-2 pt-3 pb-1">
        <Button tone="primary" className="min-w-0 flex-1 md:max-w-80" onClick={onStart}>Let's play →</Button>
        <Button onClick={() => setExample(true)}>See an example</Button>
      </div>
      {example && <Example mode={mode} onPlay={onStart} onClose={() => setExample(false)} />}
    </div>
  );
}
