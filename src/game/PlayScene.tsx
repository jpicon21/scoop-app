// Playing a section, full screen over the home page (same desk, no route change): a blank paper
// slides in from the right while the Scoop front page slides off to the left, and the reverse when
// the section is filed.
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import type { Edition, Mode } from '../../shared/types';
import { useSubmitRun } from '../lib/api';
import { getPlayer } from '../lib/player';
import { answerRun, fileRun, getLive, useScore } from './run';
import { PageTurnProvider } from './pageTurn';
import { SceneContext, type SceneCtx } from './Paper';
import { HotGame } from './HotGame';
import { PulseGame } from './PulseGame';
import { SpikeGame } from './SpikeGame';
import type { RunProps } from './types';

const RUNNERS: Record<Mode, (p: RunProps) => React.ReactNode> = { hot: HotGame, pulse: PulseGame, spike: SpikeGame };
const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
/** How the home front page moves: off to the left as play starts, back in from the right after. */
export const setHomeSlide = (s: 'out' | 'back' | null) => {
  if (s) document.documentElement.dataset.scene = s; else delete document.documentElement.dataset.scene;
};

/** Plays the run already started (startRun) for `mode`. */
export function PlayScene({ edition, mode, onDone }: { edition: Edition; mode: Mode; onDone: () => void }) {
  const submit = useSubmitRun();

  const score = useScore();
  const pageRef = useRef<HTMLElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  const [phase, setPhase] = useState<SceneCtx['phase']>('enter');

  useEffect(() => {
    const t = setTimeout(() => setPhase((p) => (p === 'enter' ? 'play' : p)), reduced() ? 0 : 1150);
    return () => clearTimeout(t);
  }, []);
  // The scene owns the screen: no page scroll behind it.
  useEffect(() => {
    const el = document.documentElement, prev = el.style.overflow;
    el.style.overflow = 'hidden';
    return () => { el.style.overflow = prev; };
  }, []);

  /** File the run (home shows its overview), slide this paper off and the front page back in. */
  const finish = () => {
    const b = fileRun(edition);
    if (b && getPlayer() && !edition.practice) submit.mutate(b);
    scrollTo(0, 0);
    setPhase('leave');
    setHomeSlide('back');
    setTimeout(() => { setHomeSlide(null); onDone(); }, reduced() ? 0 : 800);
  };
  const next: RunProps['next'] = (update) => {
    const l = getLive();
    if (!l) return;
    if (l.answers.length >= l.cap) finish(); else update();
  };
  const onLeave = () => {
    const l = getLive();
    if (l && l.answers.length < l.cap && !confirm('Leave now? This section is filed with what you have, and today’s run can’t be replayed.')) return;
    finish();
  };

  const Runner = RUNNERS[mode];
  // Portalled to <body>: the front page it sits in slides away (and a transformed parent would trap position: fixed).
  return createPortal(
    <SceneContext.Provider value={{ pageRef, hostRef, phase, onLeave }}>
      <PageTurnProvider pageRef={pageRef} hostRef={hostRef}>
        <Runner edition={edition} {...score} landed={phase === 'play'} answer={answerRun} next={next} />
      </PageTurnProvider>
    </SceneContext.Provider>,
    document.body,
  );
}
