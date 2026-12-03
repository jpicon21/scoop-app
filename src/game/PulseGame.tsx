import { useEffect, useRef, useState } from 'react';
import type { PulseItem } from '../../shared/types';
import { pulseCorrect, pulsePoints, pulseStart, tierFor } from '../../shared/game';
import { fmt, short } from '../../shared/format';
import { Button, Folio, Headline, Kicker } from '../components/ui';
import type { RunProps } from './types';

const wikiUrl = (d: PulseItem) => 'https://en.wikipedia.org/wiki/' + encodeURIComponent(d.s);

export function PulseGame({ edition, pages, points, correct, end }: RunProps) {
  const [init] = useState(() => pulseStart(edition));
  const deck = useRef(init.deck);
  const [pair, setPair] = useState({ a: init.a, b: init.b });
  const [reveal, setReveal] = useState<{ ok: boolean; up: boolean } | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const max = Math.max(...edition.pulse.map((x) => x.v));
  const pct = (v: number) => Math.max(3, Math.sqrt(v / max) * 100);
  const { a, b } = pair;

  const go = (up: boolean) => {
    if (reveal) return;
    const ok = pulseCorrect(a, b, up), guess = up ? 'up' : 'down';
    setReveal({ ok, up });
    timer.current = setTimeout(() => {
      if (!ok) return end(guess, 'miss', `${b.n} had ${fmt(b.v)} views, ${up ? 'fewer' : 'more'} than ${a.n} (${fmt(a.v)}).`);
      if (!deck.current.length) return end(guess, 'clear', "You went through every story in today's paper.");
      const next = deck.current.pop()!;
      correct(guess, pulsePoints(a, b), () => { setPair({ a: b, b: next }); setReveal(null); });
    }, 1000);
  };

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
    <>
      <Folio pages={pages} points={points} />
      <Kicker>Section B: Pulse</Kicker>
      <Headline>Higher or lower?</Headline>
      <div className="grid grid-cols-[minmax(0,1fr)] border-t border-ink md:grid-cols-2">
        <Card item={a}>
          <Num value={fmt(a.v)} label="views" />
          <Bar pct={pct(a.v)} tone="bg-ink" />
        </Card>
        <div className="relative z-[1] mx-auto -mt-2 -mb-1 bg-paper px-2 text-center font-sans text-xs font-semibold text-mute md:hidden">versus</div>
        <Card item={b} second>
          <Num
            value={reveal ? fmt(b.v) : '?'}
            label={reveal ? `${d === 0 ? 'same as the left' : `${short(Math.abs(d))} ${d > 0 ? 'more' : 'fewer'}`}${reveal.ok ? ` · ${tierFor(pulsePoints(a, b)).icon} +${pulsePoints(a, b)}` : ''}` : 'views'}
            className={reveal ? tone : 'text-mute'}
          />
          <Bar pct={reveal ? pct(b.v) : 0} tone={barTone} />
          <div className="mt-1.5 grid grid-cols-2 gap-2.5">
            <Button tone="primary" disabled={!!reveal} onClick={() => go(true)}>▲ Higher</Button>
            <Button disabled={!!reveal} onClick={() => go(false)}>▼ Lower</Button>
          </div>
        </Card>
      </div>
    </>
  );
}

function Card({ item, second, children }: { item: PulseItem; second?: boolean; children: React.ReactNode }) {
  return (
    <div className={`grid gap-1.5 py-3 md:content-start md:pt-4 md:pr-5 md:pb-1 ${second ? 'border-t border-line md:border-t-0 md:border-l md:border-ink md:pl-5' : ''}`}>
      <span className="font-sans text-[11px] font-semibold text-press">{item.t}</span>
      <p className="m-0 font-serif text-[clamp(22px,6vw,32px)]/[1.1] font-bold wrap-anywhere">
        <a className="text-inherit no-underline" target="_blank" rel="noopener" href={wikiUrl(item)}>{item.n}</a>
      </p>
      {children}
    </div>
  );
}

const Num = ({ value, label, className = '' }: { value: string; label: string; className?: string }) => (
  <div className="flex flex-wrap items-baseline gap-2">
    <span className={`font-display text-[clamp(30px,8vw,44px)] leading-none font-black whitespace-nowrap ${className}`}>{value}</span>
    <span className="font-sans text-[13px] text-mute">{label}</span>
  </div>
);

const Bar = ({ pct, tone }: { pct: number; tone: string }) => (
  <div className="h-[5px] overflow-hidden bg-line">
    <i className={`block h-full transition-[width] duration-600 motion-reduce:transition-none ${tone}`} style={{ width: `${pct}%` }} />
  </div>
);
