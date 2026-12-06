import { useState } from 'react';
import type { Mode } from '../../shared/types';
import { Button, Headline } from '../components/ui';
import { ScoringKey } from '../components/Overview';
import { Example } from './Example';
import { RULES } from './modes';

/**
 * A section's how-to, readable at a glance: headline, a few words a line, "See an example" (one question worked
 * through, in a pop-up), and at the foot what answers are worth and "Let's play".
 */
export function Intro({ mode, onStart }: { mode: Mode; onStart: () => void }) {
  const R = RULES[mode];
  const [example, setExample] = useState(false);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Headline>{R.h}</Headline>
      <ul className="rules">{R.points.map((s) => <li key={s}>{s}</li>)}</ul>
      <Button small className="mt-5 mb-5 self-start" onClick={() => setExample(true)}>See an example</Button>
      {/* the scoring sits at the foot, just above Let's play, a little smaller than the rules */}
      <ScoringKey mode={mode} brief className="mt-auto max-w-[440px] text-[12.5px]!" />
      <div className="pt-3 pb-1"><Button tone="primary" wide className="md:max-w-80" onClick={onStart}>Let's play →</Button></div>
      {example && <Example mode={mode} onPlay={onStart} onClose={() => setExample(false)} />}
    </div>
  );
}
