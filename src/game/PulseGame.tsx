import { useEffect, useRef, useState } from 'react';
import type { PulseItem } from '../../shared/types';
import { capFor, ladderValue, pulseCorrect, pulseStart } from '../../shared/game';
import { fmt, short } from '../../shared/format';
import { Choices, DockText } from './Dock';
import { Paper, type Story } from './Paper';
import type { RunProps } from './types';

const wikiUrl = (d: PulseItem) => 'https://en.wikipedia.org/wiki/' + encodeURIComponent(d.s);

/**
 * Higher or lower: each right guess is worth its place in your streak. A streak game, so no scribbled copy:
 * the stamp lands over the page with the streak on it, the coffee shows the streak, and the note ticks ✓ / ✗.
 */
export function PulseGame({ edition, answered, points, inRow, answer, next }: RunProps) {
  const cap = capFor(edition, 'pulse');
  const [init] = useState(() => pulseStart(edition));
  const deck = useRef(init.deck);
  const [pair, setPair] = useState({ a: init.a, b: init.b });
  /** The answered guess, shown until the player taps Next. */
  const [reveal, setReveal] = useState<{ ok: boolean; up: boolean; pts: number; run: number } | null>(null);
  const [stories, setStories] = useState<Story[]>([]);

  const max = Math.max(...edition.pulse.map((x) => x.v));
  const pct = (v: number) => Math.max(3, Math.sqrt(v / max) * 100);
  const { a, b } = pair;

  const go = (up: boolean) => {
    if (reveal) return;
    const ok = pulseCorrect(a, b, up), pts = ok ? ladderValue(inRow + 1) : 0;
    answer(up ? 'up' : 'down', ok, pts);
    setReveal({ ok, up, pts, run: ok ? inRow + 1 : 0 });
    setStories((x) => [...x, { label: `${b.n}: ${short(b.v)} views`, pts, stamp: ok ? `Streak ×${inRow + 1}` : inRow > 0 ? 'Streak lost' : undefined }]);
  };
  const onNext = () => next(() => { setPair({ a: b, b: deck.current.pop()! }); setReveal(null); });

  // Arrow keys: up for higher, down for lower.
  const goRef = useRef(go);
  goRef.current = go;
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.target as HTMLElement).tagName === 'INPUT') return;
      if (e.key === 'ArrowUp') { e.preventDefault(); goRef.current(true); }
      else if (e.key === 'ArrowDown') { e.preventDefault(); goRef.current(false); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  const d = b.v - a.v;
  const tone = reveal ? (reveal.ok ? 'text-ok' : 'text-press') : '';
  const barTone = reveal ? (reveal.ok ? 'bg-ok' : 'bg-press') : 'bg-ink';

  return (
    <Paper
      edition={edition}
      mode="pulse"
      answered={answered}
      points={points}
      stories={stories}
      copy={false}
      tally="check"
      mug={{ value: inRow, label: 'streak', aria: `Streak: ${inRow} in a row` }}
      headline={<>More or fewer readers than {a.n}?</>}
      art={
        <div className="grid grid-cols-[minmax(0,1fr)] border-y border-line md:grid-cols-2">
          <Card item={a}>
            <Num value={fmt(a.v)} label="views" />
            <Bar pct={pct(a.v)} tone="bg-ink" />
          </Card>
          <Card item={b} second>
            <Num
              value={reveal ? fmt(b.v) : '?'}
              label={reveal ? (d === 0 ? 'same as the left' : `${short(Math.abs(d))} ${d > 0 ? 'more' : 'fewer'}`) : 'views'}
              className={reveal ? tone : 'text-mute'}
            />
            <Bar pct={reveal ? pct(b.v) : 0} tone={barTone} />
          </Card>
        </div>
      }
      verdict={reveal && {
        pts: reveal.pts, last: answered >= cap, onNext,
        text: reveal.ok
          ? `${b.n} had ${fmt(b.v)} views${reveal.run > 1 ? `: ${reveal.run} right in a row` : ''}.`
          : `${b.n} had ${fmt(b.v)} views, ${b.v > a.v ? 'more' : 'fewer'} than ${a.n}. Streak reset.`,
      }}
      controls={
        <div className="grid gap-2">
          <DockText aside={inRow > 0 && `🔥 ${inRow} in a row`}>Did <b>{b.n}</b> get more views?</DockText>
          <Choices first={{ label: '▲ Higher', onClick: () => go(true) }} second={{ label: '▼ Lower', onClick: () => go(false) }} />
        </div>
      }
    />
  );
}

/** One topic: its category, its name (a link to its article), then whatever goes under it. */
export function Card({ item, second, children }: { item: PulseItem; second?: boolean; children: React.ReactNode }) {
  return (
    <div className={`grid gap-1.5 py-3 md:content-start md:pt-4 md:pr-5 md:pb-1 ${second ? 'border-t border-line md:border-t-0 md:border-l md:border-ink md:pl-5' : ''}`}>
      <span className="font-sans text-[11px] font-semibold text-press">{item.t}</span>
      <p className="m-0 font-serif text-[clamp(18px,4.6vw,23px)]/[1.15] font-bold wrap-anywhere">
        <a className="text-inherit no-underline" target="_blank" rel="noopener" href={wikiUrl(item)}>{item.n}</a>
      </p>
      {children}
    </div>
  );
}

export const Num = ({ value, label, className = '' }: { value: string; label: string; className?: string }) => (
  <div className="flex flex-wrap items-baseline gap-2">
    <span className={`font-display text-[clamp(24px,6vw,32px)] leading-none font-black whitespace-nowrap ${className}`}>{value}</span>
    <span className="font-sans text-[13px] text-mute">{label}</span>
  </div>
);

export const Bar = ({ pct, tone }: { pct: number; tone: string }) => (
  <div className="h-[5px] overflow-hidden bg-line">
    <i className={`block h-full transition-[width] duration-600 motion-reduce:transition-none ${tone}`} style={{ width: `${pct}%` }} />
  </div>
);
