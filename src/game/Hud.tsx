// The play screen's HUD pieces (Paper.tsx): the question count on a sticky note, and a number in a cup of joe.
import { tierFor } from '../../shared/game';

/** How the sticky note marks an answered question: its score's tier icon, or just right (✓) / wrong (✗). */
export type Tally = 'tier' | 'check';

/** "Question 3 of 12", with a box per question: answered ones marked, the current one outlined in red. */
export function StickyNote({ q, cap, scores, tally = 'tier' }: { q: number; cap: number; scores: number[]; tally?: Tally }) {
  return (
    <div className="sticky-note" aria-label={`Question ${q} of ${cap}`}>
      <div className="text-[19px] leading-none">Question {q} <span className="text-[15px]">of {cap}</span></div>
      <div className="mt-1 flex flex-wrap justify-center gap-[2px]" aria-hidden>
        {Array.from({ length: cap }, (_, i) => i >= scores.length
          ? <i key={i} className={`note-box ${i === scores.length ? 'is-now' : ''}`} />
          : tally === 'check'
            ? <Check key={i} ok={scores[i] > 0} />
            : <i key={i} className="note-emoji">{scores[i] > 0 ? tierFor(scores[i]).icon : '❌'}</i>)}
      </div>
    </div>
  );
}

/** A box ticked in green, or crossed out in red. */
const Check = ({ ok }: { ok: boolean }) => (
  <i className={`note-box ${ok ? 'is-ok' : 'is-miss'}`}>
    <svg viewBox="0 0 12 12"><path d={ok ? 'M2 6.5 4.8 9.3 10.2 2.6' : 'M2.6 2.6 9.4 9.4M9.4 2.6 2.6 9.4'} /></svg>
  </i>
);

/** A number in a cup of coffee (the score, or Pulse's streak); a ripple runs across it each time it changes. */
export function Mug({ value, label, aria }: { value: number; label: string; aria: string }) {
  return (
    <div className="mug" role="img" aria-label={aria}>
      <div className="mug-coffee">
        <i key={value} className="mug-ripple" />
        <span key={`s${value}`} className="mug-score tabular-nums">{value}</span>
        <span className="mug-label">{label}</span>
      </div>
    </div>
  );
}
