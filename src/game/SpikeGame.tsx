import { useEffect, useRef, useState, type FormEvent } from 'react';
import { useSize } from '../components/useSize';
import { HINT_COST, HINT_MAX, SPIKE_SECONDS, TIMEOUT, capFor, dayTopics, exactHot, matchHot, partOf, rankOn, spikeClues, spikeHeadline, spikeHints, spikeScore, spikeStart, spikeViews, suggests, typoOf, type Spike, type SpikeClues, type Topic } from '../../shared/game';
import { dayLabel as day, short } from '../../shared/format';
import { AnswerBox, Countdown, DockHint } from './Dock';
import { Paper, type Story } from './Paper';
import type { RunProps } from './types';

/**
 * Spike Watch plays like What's Hot: name the story behind the spike. The question says what kind of story it
 * is ("What athlete caused this spike?"). The exact story is worth 75; otherwise the closer your answer ranks to
 * it on the day's list, the more it's worth. Keep guessing until the clock runs out: a guess that wouldn't score
 * is wiped, a misspelled one is corrected for you when it's 80% right or part of a longer name ("Did you mean")
 * or else gets a nudge, and
 * when time's up whatever is in the box is the answer. Under the chart, other stories big that day give
 * a lead; they're never the answer, and naming one scores nothing. Stuck: "Give me a hint", up to two about
 * the answer itself, each 2 points off the score so far (never below 0). No scribbled copy: the score is stamped straight over the page.
 */
export function SpikeGame({ edition, answered, points, landed, answer, hint: payHint, next }: RunProps) {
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
  /** Hints taken on this spike (a ref too, for the clock's closure), and what they cost (less at a low score). */
  const [shown, setShown] = useState(0);
  const shownRef = useRef(0);
  shownRef.current = shown;
  const paid = useRef(0);

  const s: Spike = order[round];
  const real = rankOn(edition, spikeViews(s));
  const dayLabel = (i: number) => day(edition.spikeStart, i);

  const valueRef = useRef('');
  valueRef.current = value;

  const settle = (raw: string, pts: number, text: string, label = raw || 'Time ran out', stamp?: string) => {
    answer(raw, pts > 0, pts);
    setStories((x) => [...x, { label, pts, stamp }]);
    const n = shownRef.current, them = n === 1 ? 'The hint' : `The ${n} hints`;
    const cost = !n ? '' : paid.current ? ` ${them} cost ${paid.current} ${paid.current === 1 ? 'point' : 'points'}.` : ` ${them} cost nothing: your score can't go below 0.`;
    setVerdict({ pts, text: text + cost });
    setHint(null);
  };
  const takeHint = () => {
    if (verdict || !landed || shownRef.current >= HINT_MAX) return;
    paid.current += payHint();
    shownRef.current += 1; // a quick second tap sees this one
    setShown(shownRef.current);
    input.current?.focus();
  };
  /** Files a named story: scored by how close it ranks to the real one. */
  const file = (raw: string, named: Topic) => {
    setUsed((u) => [...u, named.n]);
    const { value: pts, yours, clue } = spikeScore(edition, s, named);
    const off = Math.abs(yours - real);
    settle(raw, pts, named.n === s.n
      ? `${s.n}, #${real} on yesterday's list.`
      : clue ? `It was ${s.n} (#${real}). ${named.n} was one of the clues, so it can't score.`
      : `It was ${s.n} (#${real}). ${named.n} is #${yours}, ${off} ranks off${pts ? '.' : ', too far to score.'}`,
    named.n, named.n === s.n ? 'Exact story' : clue ? 'A clue' : `${off} ${off === 1 ? 'rank' : 'ranks'} off`);
  };
  /** Time's up: whatever is in the box is the answer, judged the way the server replays it (small typos count). */
  const timeUp = () => {
    const v = valueRef.current.trim();
    if (!v) return settle(TIMEOUT, 0, `Time's up. It was ${s.n} (#${real} on yesterday's list).`);
    const named = matchHot(dayTopics(edition), v);
    if (named && !used.includes(named.n)) return file(v, named);
    settle(v, 0, `Time's up. It was ${s.n} (#${real} on yesterday's list).`);
  };
  const onNext = () => next(() => { setRound((r) => r + 1); setValue(''); setVerdict(null); setHint(null); setShown(0); paid.current = 0; });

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
    const sc = named && spikeScore(edition, s, named);
    if (named && sc?.value) return file(v, named);
    if (named && sc?.clue) { setHint(`${named.n} is a clue, not the answer. Keep guessing.`); setValue(''); return; }
    if (named) { setHint(`Not ${named.n}: too far off. Keep guessing.`); setValue(''); return; }
    // At least 80% right, or part of a longer name ("uk championship" for "2026 UK Championship"): the name is
    // filled in for them to file. Any other typo: a nudge to fix it.
    const typo = typoOf(topics, v);
    const sug = typo && suggests(v, typo.k) ? typo.it : partOf(topics, v)?.it;
    if (sug) {
      if (used.includes(sug.n)) { setHint(`Already used ${sug.n}. Try another.`); setValue(''); return; }
      setValue(sug.n); setHint(`Did you mean "${sug.n}"?`); return;
    }
    if (typo) { setHint(`"${v}" looks misspelled. Fix it and try again.`); return; }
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
      headline={spikeHeadline(edition, s)}
      copy={false}
      art={<>
        <SpikeChart key={round} spike={s} dayLabel={dayLabel} />
        <Clues clues={spikeClues(edition, s)} />
        <Hints hints={spikeHints(s).slice(0, shown)} onHint={landed && !verdict && shown < HINT_MAX ? takeHint : null} />
      </>}
      verdict={verdict && { ...verdict, last: answered >= cap, onNext }}
      controls={
        <>
          <Countdown left={left} total={SPIKE_SECONDS}>{Math.ceil(left)}s · near misses still score</Countdown>
          <DockHint>{hint}</DockHint>
          <AnswerBox inputRef={input} value={value} onChange={(v) => { setValue(v); if (hint) setHint(null); }} onSubmit={submit} placeholder="Name the story" />
        </>
      }
    />
  );
}

/** Other stories big that day, under the chart: a lead on the spike's story, never the story itself.
 * `compact`: smaller rows, for the example pop-up. */
export function Clues({ clues, compact }: { clues: SpikeClues; compact?: boolean }) {
  if (!clues.list.length) return null;
  return (
    <div className="pt-2.5 pb-1">
      <div className="flex items-baseline justify-between gap-3 font-sans text-[10px] font-semibold tracking-wider uppercase">
        <span className="text-press">{clues.topic ? `Also big in ${clues.topic}` : 'Also big that day'}</span>
        <span className="text-mute">Clues, not answers</span>
      </div>
      <ol className="m-0 mt-1 list-none border-t border-ink p-0">
        {clues.list.map((c) => (
          <li key={c.n} className={`flex items-baseline justify-between gap-3 border-b border-line ${compact ? 'py-1' : 'py-1.5'}`}>
            <span className={`min-w-0 truncate font-serif font-bold ${compact ? 'text-[14px]/[1.2]' : 'text-[16px]/[1.2]'}`}>{c.n}</span>
            <span className="shrink-0 font-sans text-[12px] text-mute tabular-nums">{short(c.v)} views</span>
          </li>
        ))}
      </ol>
    </div>
  );
}

/**
 * The hints taken on a spike, then "Give me a hint" for the next one (gone once both are out, or the spike is
 * answered). Tapping it keeps the answer box focused. `compact`: smaller, for the example pop-up.
 */
export function Hints({ hints, onHint, compact }: { hints: string[]; onHint: (() => void) | null; compact?: boolean }) {
  if (!hints.length && !onHint) return null;
  return (
    <div className="pb-1">
      {hints.length > 0 && (
        <ol className="m-0 list-none p-0">
          {hints.map((h, i) => (
            <li key={i} className={`flex items-baseline gap-2 border-b border-line font-sans ${compact ? 'py-1 text-[12.5px]/[1.3]' : 'py-1.5 text-[13.5px]/[1.3]'}`}>
              <span className="shrink-0 text-[10px] font-semibold tracking-wider text-press uppercase">Hint {i + 1}</span>
              <span className="min-w-0">{h}</span>
            </li>
          ))}
        </ol>
      )}
      {onHint && (
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={onHint}
          className="mt-2 inline-flex cursor-pointer items-baseline gap-1.5 rounded-[2px] border-[1.5px] border-ink bg-paper px-2.5 py-1 font-sans text-[13px] font-semibold hover:bg-ink hover:text-paper">
          <span aria-hidden>💡</span>{hints.length ? 'Give me another hint' : 'Give me a hint'}
          <span className="text-[11px] font-normal opacity-70">−{HINT_COST} pts</span>
        </button>
      )}
    </div>
  );
}

/** A month of daily views with its peak marked. `className` sets the height. */
export function SpikeChart({ spike, dayLabel, className = 'h-[180px] md:h-[230px]' }: { spike: Spike; dayLabel: (i: number) => string; className?: string }) {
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
    <div ref={box} className={`relative mb-1 border-y border-line ${className}`}>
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
