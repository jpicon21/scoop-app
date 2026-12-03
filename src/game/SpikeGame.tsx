import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { spikeDeal, spikePoints, spikeStart, tierFor, type Spike } from '../../shared/game';
import { dayLabel as day, short } from '../../shared/format';
import { Button, Folio, Headline, Kicker } from '../components/ui';
import type { RunProps } from './types';

export function SpikeGame({ edition, pages, points, correct, end }: RunProps) {
  // The deck and RNG are mutated as rounds are dealt, always from event handlers, never during render.
  const [init] = useState(() => spikeStart(edition));
  const [round, setRound] = useState(init.first);
  const [picked, setPicked] = useState<Spike | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  const dayLabel = (i: number) => day(edition.spikeStart, i);
  const { s, opts } = round;

  const pick = (o: Spike) => {
    if (picked) return;
    setPicked(o);
    const ok = o === s;
    timer.current = setTimeout(() => {
      if (!ok) return end(o.s, 'miss', `That spike was ${s.n}: ${short(Math.max(...s.d))} views on ${dayLabel(s.pk)}.`);
      if (!init.deck.length) return end(o.s, 'clear', "You solved every spike in today's paper.");
      const pts = spikePoints(round);
      const next = spikeDeal(init.all, init.deck, init.rng);
      correct(o.s, pts, () => { setRound(next); setPicked(null); });
    }, 900);
  };

  return (
    <>
      <Folio pages={pages} points={points} />
      <Kicker>Section C: Spike Detective</Kicker>
      <Headline>Whose spike is this?</Headline>
      <SpikeChart spike={s} dayLabel={dayLabel} />
      <div className="grid grid-cols-[minmax(0,1fr)] gap-2 md:grid-cols-2">
        {opts.map((o) => (
          <Button key={o.s} disabled={!!picked} onClick={() => pick(o)} tone={picked ? (o === s ? 'ok' : o === picked ? 'no' : 'default') : 'default'}>
            {o.n}{picked === s && o === s && ` · ${tierFor(spikePoints(round)).icon} +${spikePoints(round)}`}
          </Button>
        ))}
      </div>
    </>
  );
}

function SpikeChart({ spike, dayLabel }: { spike: Spike; dayLabel: (i: number) => string }) {
  const box = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState({ W: 0, H: 0 });
  useLayoutEffect(() => {
    const el = box.current!;
    const ro = new ResizeObserver(() => setSize({ W: el.clientWidth, H: el.clientHeight }));
    ro.observe(el);
    setSize({ W: el.clientWidth, H: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const { W, H } = size, d = spike.d, mx = Math.max(...d), n = d.length, pt = 30, pb = 22;
  const x = (i: number) => 4 + (i * (W - 8)) / (n - 1);
  const y = (v: number) => pt + (1 - v / mx) * (H - pt - pb);
  const pts = d.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const px = x(spike.pk);
  const anchor = px > W * 0.66 ? 'end' : px < W * 0.34 ? 'start' : 'middle';
  const ticks = W < 520 ? [0, n - 1] : [0, Math.round((n - 1) / 3), Math.round((2 * (n - 1)) / 3), n - 1];
  const label = { fontSize: 11, fontFamily: 'Libre Franklin,system-ui,sans-serif', fill: 'currentColor' } as const;

  return (
    <div ref={box} className="relative mb-3.5 h-[210px] border-t border-b border-t-ink border-b-line md:h-[270px]">
      {W > 0 && (
        <svg className="absolute inset-0 size-full text-ink" role="img" aria-label="Daily views over the last month">
          <polygon points={`${x(0)},${y(0)} ${pts} ${x(n - 1)},${y(0)}`} fill="var(--color-press)" opacity=".12" />
          <polyline points={pts} fill="none" stroke="currentColor" strokeWidth="2.25" strokeLinejoin="round" />
          <circle cx={px} cy={y(mx)} r="4.5" fill="var(--color-press)" />
          <text x={px} y={y(mx) - 10} textAnchor={anchor} {...label} fontSize={12} fontWeight={600}>
            Peak: {short(mx)} on {dayLabel(spike.pk)}
          </text>
          {ticks.map((i) => (
            <text key={i} x={x(i)} y={H - 5} textAnchor={i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle'} {...label} opacity=".6">
              {dayLabel(i)}
            </text>
          ))}
        </svg>
      )}
    </div>
  );
}
