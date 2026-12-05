// "See an example" on a section's intro: one question worked through in three steps (the question, your answer,
// the score), drawn with the game's own pieces. Well-known topics with made-up numbers, not today's edition, so
// it gives nothing away; the points come from the real rules.
import { useEffect, useRef, type ReactNode } from 'react';
import type { Mode, PulseItem } from '../../shared/types';
import { HINT_COST, HINT_MAX, SPIKE_EXACT, SPIKE_QUESTION, HOT_HELP, HOT_QUESTIONS, HOT_NOUNS, hotValue, ladderValue, spikeHints, tierFor, tierRule, type Spike } from '../../shared/game';
import { dayLabel, fmt, short } from '../../shared/format';
import { Button, Kicker } from '../components/ui';
import { modeInfo } from './modes';
import { ScoreStamp } from './Paper';
import { Choices } from './Dock';
import { Clues, Hints, SpikeChart } from './SpikeGame';
import { Bar, Card, Num } from './PulseGame';

/** One step of the example: a numbered heading, what happens, and how it looks. */
function Step({ n, title, text, children }: { n: number; title: string; text: ReactNode; children?: ReactNode }) {
  return (
    <section className="grid gap-1.5">
      <h3 className="m-0 flex items-center gap-2 font-sans text-[11px] font-semibold tracking-[.12em] text-press uppercase">
        <span className="grid size-5 place-items-center rounded-full bg-press text-[11px] tracking-normal text-white">{n}</span>{title}
      </h3>
      <p className="m-0 font-serif text-[15px]/[1.35]">{text}</p>
      {children}
    </section>
  );
}

/** A typed answer, as it sits in the answer box. */
const Typed = ({ children }: { children: string }) => (
  <div className="grid grid-cols-[minmax(0,1fr)_auto] gap-2" aria-hidden>
    <div className="flex min-h-[40px] items-center rounded-[2px] border-[1.5px] border-ink bg-field px-3 font-serif text-[16px]">{children}<i className="ml-px h-5 w-px animate-pulse bg-ink" /></div>
    <span className="grid place-items-center rounded-[2px] border-[1.5px] border-ink bg-ink px-4 font-sans text-[15px] font-semibold text-paper">File</span>
  </div>
);

/* ---------------------------------------------------------------- the examples */

function HotExample() {
  const answer = 'The Godfather', rank = 3, size = 400;
  const pts = hotValue(rank, size), rule = tierRule('hot', tierFor(pts));
  return (
    <>
      <Step n={1} title="The question" text="A category, with what counts under it.">
        <div className="border-y border-line py-2">
          <p className="m-0 font-serif text-[20px]/[1.15] font-extrabold">{HOT_QUESTIONS.film}</p>
          <p className="m-0 mt-1 font-serif text-[14px]/[1.3] text-mute italic">{HOT_HELP.film}</p>
        </div>
      </Step>
      <Step n={2} title="You answer" text="Type the one in it you think the most people read about on Wikipedia yesterday, and file it.">
        <Typed>{answer}</Typed>
      </Step>
      <Step n={3} title="You score" text={<>{answer} is #{rank} in {HOT_NOUNS.film} on yesterday’s list ({rule[0].toLowerCase() + rule.slice(1)}): <b>{pts} points</b>. The #1 movie would have been The Scoop, worth 75.</>}>
        <div className="py-2 pl-3"><ScoreStamp mini story={{ label: answer, pts }} /></div>
      </Step>
    </>
  );
}

/** A month of views with one big spike near the end, with its kind and hints as the nightly job writes them. */
const SPIKE: Spike = {
  n: 'Grammy Awards', s: 'Grammy_Awards', pk: 24, k: 'event',
  h: ['A yearly ceremony, usually held in Los Angeles.', 'The music industry’s biggest prizes, handed out each February.'],
  d: [21, 19, 22, 20, 18, 23, 25, 22, 21, 24, 26, 25, 23, 27, 30, 28, 33, 36, 41, 52, 66, 95, 180, 610, 2150, 940, 310, 140, 90, 70, 61].map((k) => k * 1000),
};

function SpikeExample() {
  const pts = SPIKE_EXACT;
  return (
    <>
      <Step n={1} title="The question" text={<><b>{SPIKE_QUESTION}</b> Name the story.</>}>
        <SpikeChart spike={SPIKE} dayLabel={(i) => dayLabel('2026-01-08', i)} className="h-[80px]" />
        <Clues compact clues={{ topic: 'Music', list: [{ n: 'Bad Bunny', v: 412_000 }, { n: 'Billie Eilish', v: 268_000 }, { n: 'Sabrina Carpenter', v: 191_000 }] }} />
      </Step>
      <Step n={2} title="You answer" text={<>Stuck? Tap <b>Give Hint</b>: up to {HINT_MAX} per spike, {HINT_COST} points off each. Then it clicks: awards night.</>}>
        <div aria-hidden className="grid gap-2">
          <Hints compact hints={spikeHints(SPIKE).slice(0, 1)} onHint={null} />
          <Typed>{SPIKE.n}</Typed>
        </div>
      </Step>
      <Step n={3} title="You score" text={<>The exact story: <b>{pts} points</b>, {pts - HINT_COST} after the hint. A near miss still scores some.</>}>
        <div className="py-2 pl-3"><ScoreStamp mini story={{ label: SPIKE.n, pts, stamp: 'Exact story' }} /></div>
      </Step>
    </>
  );
}

const A: PulseItem = { n: 'Albert Einstein', s: 'Albert_Einstein', v: 9741, t: 'Science' };
const B: PulseItem = { n: 'The Beatles', s: 'The_Beatles', v: 25310, t: 'Music' };

function PulseExample() {
  const pct = (v: number) => Math.max(3, Math.sqrt(v / Math.max(A.v, B.v)) * 100), pts = ladderValue(1);
  return (
    <>
      <Step n={1} title="The question" text={<>More or fewer readers than {A.n}?</>}>
        <div className="grid border-y border-line">
          <Card item={A}><Num value={fmt(A.v)} label="views" /><Bar pct={pct(A.v)} tone="bg-ink" /></Card>
          <Card item={B} second><Num value="?" label="views" className="text-mute" /><Bar pct={0} tone="bg-ink" /></Card>
        </div>
      </Step>
      <Step n={2} title="You answer" text={<>Did {B.n} get more views? You think so: Higher.</>}>
        <div className="pointer-events-none" aria-hidden><Choices first={{ label: '▲ Higher', onClick: () => {} }} second={{ label: '▼ Lower', onClick: () => {} }} /></div>
      </Step>
      <Step n={3} title="You score" text={<>{B.n} had {fmt(B.v)} views, {short(B.v - A.v)} more: right, <b>{pts} points</b>. Every right guess in a row is worth more, and from the 8th on each is The Scoop, worth 75; a miss starts the streak again.</>}>
        <div className="py-2 pl-3"><ScoreStamp mini story={{ label: B.n, pts, stamp: 'Streak ×1' }} /></div>
      </Step>
    </>
  );
}

const EXAMPLES: Record<Mode, () => ReactNode> = { hot: HotExample, spike: SpikeExample, pulse: PulseExample };

/**
 * The example as a pop-up: close it (×, Esc or a tap outside), or start playing from it. The example scrolls if it
 * has to; "Let's play" stays pinned to the bottom.
 */
export function Example({ mode, onPlay, onClose }: { mode: Mode; onPlay: (() => void) | null; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);
  const Body = EXAMPLES[mode];
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      onClick={(e) => { if (e.target === e.currentTarget) dialog.current?.close(); }} // a tap outside the card
      aria-labelledby="example-title"
      className="m-auto max-h-[92dvh] w-[min(94vw,460px)] flex-col overflow-hidden border border-ink bg-paper grain p-0 text-ink outline outline-offset-3 outline-ink backdrop:bg-ink/55 open:flex"
    >
      <div className="grid min-h-0 flex-1 gap-4 overflow-y-auto p-4 md:p-6">
        <div className="flex items-start justify-between gap-3">
          <div>
            <Kicker>{modeInfo(mode).icon} {modeInfo(mode).nm} · Example</Kicker>
            <h2 id="example-title" className="m-0 mt-0.5 font-serif text-[clamp(22px,5.4vw,28px)]/[1.1] font-extrabold">How one question works</h2>
          </div>
          <button type="button" onClick={() => dialog.current?.close()} aria-label="Close" className="-mt-2 -mr-2 grid size-10 shrink-0 cursor-pointer place-items-center font-sans text-[28px] leading-none hover:text-press">×</button>
        </div>
        <Body />
      </div>
      {onPlay && (
        <div className="shrink-0 border-t border-line px-4 py-3 md:px-6 md:py-4">
          <Button tone="primary" wide onClick={() => { dialog.current?.close(); onPlay(); }}>Let's play →</Button>
        </div>
      )}
    </dialog>
  );
}
