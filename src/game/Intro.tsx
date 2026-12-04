import type { Mode } from '../../shared/types';
import { Button, Dek, Headline } from '../components/ui';
import { RULES } from './modes';

/** A section's how-to: headline, the rules as bullets, and "Let's play" pinned to the foot. */
export function Intro({ mode, onStart }: { mode: Mode; onStart: (() => void) | null }) {
  const R = RULES[mode];
  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <Headline>{onStart ? R.h : 'No spikes today'}</Headline>
      {onStart ? (
        <>
          <ul className="rules">{R.points.map((s) => <li key={s}>{s}</li>)}</ul>
          <div className="mt-auto pt-3 pb-1"><Button tone="primary" wide className="md:max-w-80" onClick={onStart}>Let's play →</Button></div>
        </>
      ) : (
        <Dek>The news was quiet. Check back tomorrow.</Dek>
      )}
    </div>
  );
}
