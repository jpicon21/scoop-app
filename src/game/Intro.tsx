import { useState } from 'react';
import type { Mode } from '../../shared/types';
import { Button, Dek, Headline } from '../components/ui';
import { ScoringKey } from '../components/Overview';
import { Example } from './Example';
import { RULES } from './modes';

/**
 * A section's how-to, readable at a glance: headline, a few short lines, "See an example" (one question worked
 * through, in a pop-up), what answers are worth, and "Let's play" at the foot.
 */
export function Intro({ mode, onStart }: { mode: Mode; onStart: (() => void) | null }) {
  const R = RULES[mode];
  const [example, setExample] = useState(false);
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Headline>{onStart ? R.h : 'No spikes today'}</Headline>
      {onStart ? (
        <>
          <ul className="rules">{R.points.map((s) => <li key={s}>{s}</li>)}</ul>
          <Button small className="mt-2 self-start" onClick={() => setExample(true)}>See an example</Button>
          <ScoringKey mode={mode} brief className="mt-3 max-w-[440px]" />
          <div className="mt-auto pt-3 pb-1"><Button tone="primary" wide className="md:max-w-80" onClick={onStart}>Let's play →</Button></div>
          {example && <Example mode={mode} onPlay={onStart} onClose={() => setExample(false)} />}
        </>
      ) : (
        <Dek>The news was quiet. Check back tomorrow.</Dek>
      )}
    </div>
  );
}
