import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSize } from '../components/useSize';
import { SPIKE_SECONDS, TIMEOUT, capFor, dayTopics, exactHot, matchHot, rankOn, spikeScore, spikeStart, spikeViews, type Spike, type Topic } from '../../shared/game';
import { dayLabel as day, short } from '../../shared/format';
import { Button } from '../components/ui';
import { Paper, type Story } from './Paper';
import type { RunProps } from './types';

/**
 * Spike Detective plays like What's Hot: name the story behind the spike. The exact story is worth 50;
 * otherwise the closer your answer ranks to it on the day's list, the more it's worth. Keep guessing
 * until the clock runs out: a guess that wouldn't score is wiped, a misspelled one gets a nudge, and
 * when time's up whatever is in the box is the answer.
 */
export function SpikeGame({ edition, answered, points, landed, answer, next }: RunProps) {
  const [order] = useState(() => spikeStart(edition));
  const cap = capFor(edition, 'spike');
  const [round, setRound] = useState(0);
  const [used, setUsed] = useState<string[]>([]);
  const [stories, setStories] = useState<Story[]>([]);
  const [left, setLeft] = useState(SPIKE_SECONDS);
  /** A nudge above the box: misspelled, not on the list, too far off, already used. */
  const [hint, setHint] = useState<string | null>(null);
  /** The answered spike's result, shown until the player taps Next. */
  const [verdict, setVerdict] = useState<{ pts: number; text: string } | null>(null);
  const [value, setValue] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const s: Spike = order[round];
  const real = rankOn(edition, spikeViews(s));
  const dayLabel = (i: number) => day(edition.spikeStart, i);

  const valueRef = useRef('');
  valueRef.current = value;

  const settle = (raw: string, pts: number, text: string, label = raw || 'Time ran out', kicker = '') => {
    answer(raw, pts > 0, pts);
    setStories((x) => [...x, { label, kicker, pts }]);
    setVerdict({ pts, text });
    setHint(null);
  };
  /** Files a named story: scored by how close it ranks to the real one. */
  const file = (raw: string, named: Topic) => {
    setUsed((u) => [...u, named.n]);
    const { value: pts, yours } = spikeScore(edition, s, named);
    const off = Math.abs(yours - real);
    settle(raw, pts, named.n === s.n
      ? `${s.n}, #${real} on yesterday's list.`
      : `It was ${s.n} (#${real}). ${named.n} is #${yours}, ${off} ranks off${pts ? '.' : ', too far to score.'}`,
    named.n, named.n === s.n ? 'Exact story' : `${off} ${off === 1 ? 'rank' : 'ranks'} off`);
  };
  /** Time's up: whatever is in the box is the answer, judged the way the server replays it (small typos count). */
  const timeUp = () => {
    const v = valueRef.current.trim();
    if (!v) return settle(TIMEOUT, 0, `Time's up. It was ${s.n} (#${real} on yesterday's list).`);
    const named = matchHot(dayTopics(edition), v);
    if (named && !used.includes(named.n)) return file(v, named);
    settle(v, 0, `Time's up. It was ${s.n} (#${real} on yesterday's list).`);
  };
  const onNext = () => next(() => { setRound((r) => r + 1); setValue(''); setVerdict(null); setHint(null); });

  // One countdown per spike, stopped once it's answered.
  useEffect(() => {
    if (verdict || !landed) return;
    const deadline = performance.now() + SPIKE_SECONDS * 1000;
    setLeft(SPIKE_SECONDS);
    const id = setInterval(() => {
      const t = (deadline - performance.now()) / 1000;
      setLeft(Math.max(0, t));
      if (t <= 0) { clearInterval(id); timeUp(); }
    }, 100);
    input.current?.focus();
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round, verdict == null, landed]);


  // Enter: an exact name that would score files it. Misspelled: a nudge, and the word stays.
  // Not on the list, or too far off to score: wiped, keep guessing.
  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = value.trim();
    if (!v || verdict) return;
    const topics = dayTopics(edition), named = exactHot(topics, v);
    if (named && used.includes(named.n)) { setHint(`Already used ${named.n}. Try another.`); setValue(''); return; }
    if (named && spikeScore(edition, s, named).value > 0) return file(v, named);
    if (named) { setHint(`Not ${named.n}: too far off. Keep guessing.`); setValue(''); return; }
    if (matchHot(topics, v)) { setHint(`"${v}" looks misspelled. Fix it and try again.`); return; }
    setHint(`"${v}" isn't on the list. Keep guessing.`);
    setValue('');
  };


  return (
    <Paper
      edition={edition}
      mode="spike"
      answered={answered}
      points={points}
      stories={stories}
      headline="Whose spike is this?"
      art={<SpikeChart key={round} spike={s} dayLabel={dayLabel} />}
      verdict={verdict && { ...verdict, last: answered >= cap, onNext }}
      controls={
        <>
          <div className="mb-2 flex items-center gap-3 font-sans text-[13px] text-mute" aria-live="polite">
            <div className="h-1 flex-1 bg-line">
              <i className="block h-full origin-left bg-press" style={{ transform: `scaleX(${left / SPIKE_SECONDS})` }} />
            </div>
            <span className="text-right">{Math.ceil(left)}s · near misses still score</span>
          </div>
          {hint && <p role="status" className="hint-line m-0 mb-2 font-sans text-[14px] font-semibold">{hint}</p>}
          <form onSubmit={submit} autoComplete="off" className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
            <input
              ref={input}
              value={value}
              onChange={(e) => { setValue(e.target.value); if (hint) setHint(null); }}
              aria-label="Your answer"
              placeholder="Name the story"
              autoCapitalize="words"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="go"
              maxLength={120}
              className="min-h-[42px] w-full rounded-[2px] border-[1.5px] border-ink bg-field px-3 font-serif text-[16px] text-ink"
            />
            <Button tone="primary">File</Button>
          </form>
        </>
      }
    />
  );
}

function SpikeChart({ spike, dayLabel }: { spike: Spike; dayLabel: (i: number) => string }) {
  const [box, { W, H }] = useSize<HTMLDivElement>();
  const d = spike.d, mx = Math.max(...d), n = d.length, pt = 30, pb = 22;
  const x = (i: number) => 4 + (i * (W - 8)) / (n - 1);
  const y = (v: number) => pt + (1 - v / mx) * (H - pt - pb);
  const pts = d.map((v, i) => `${x(i).toFixed(1)},${y(v).toFixed(1)}`).join(' ');
  const px = x(spike.pk);
  const anchor = px > W * 0.66 ? 'end' : px < W * 0.34 ? 'start' : 'middle';
  const ticks = W < 520 ? [0, n - 1] : [0, Math.round((n - 1) / 3), Math.round((2 * (n - 1)) / 3), n - 1];
  const label = { fontSize: 11, fontFamily: 'Libre Franklin,system-ui,sans-serif', fill: 'currentColor' } as const;

  return (
    <div ref={box} className="relative mb-1 h-[180px] border-y border-line md:h-[230px]">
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
