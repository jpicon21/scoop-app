import type { Mode } from '../../shared/types';
import { Button, Dek, Headline, Kicker } from '../components/ui';
import { modeInfo, RULES } from './modes';

export function Intro({ mode, onStart }: { mode: Mode; onStart: (() => void) | null }) {
  const md = modeInfo(mode), R = RULES[mode];
  return (
    <>
      <Kicker>{md.sec}: {md.nm}</Kicker>
      <Headline>{onStart ? R.h : 'No spikes today'}</Headline>
      {onStart ? (
        <>
          <Dek>How to play</Dek>
          <ol className="steps">{R.steps.map((s) => <li key={s}><span>{s}</span></li>)}</ol>
          <p className="mt-0 mb-4 font-sans text-sm/[1.45] text-mute">
            {R.tip} You get one run per section each day, and it starts when you tap Start.
          </p>
          <Button tone="primary" wide className="md:max-w-80" onClick={onStart}>Start {md.nm}</Button>
        </>
      ) : (
        <Dek>The news was quiet. Check back tomorrow.</Dek>
      )}
    </>
  );
}
