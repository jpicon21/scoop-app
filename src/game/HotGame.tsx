import { useEffect, useRef, useState, type FormEvent } from 'react';
import { HOT_QUESTIONS, HOT_SECONDS, hotPoints, hotStart, matchHot, tierFor, type HotEntry } from '../../shared/game';
import { Button, Folio, Headline, Kicker } from '../components/ui';
import type { RunProps } from './types';

export function HotGame({ edition, pages, points, correct, end }: RunProps) {
  // Initializer is pure (its own RNG), so StrictMode's double call can't skew the daily order.
  const [{ hot, order }] = useState(() => hotStart(edition));
  const [round, setRound] = useState(0);
  const [got, setGot] = useState<{ it: HotEntry; pts: number }[]>([]);
  const [left, setLeft] = useState(HOT_SECONDS);
  const [hold, setHold] = useState<string | null>(null);
  const [value, setValue] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const cat = order[round % order.length];
  const list = hot[cat];
  const top3 = list.slice(0, 3).map((x) => x.n).join(', ');

  // One countdown per round; finishing unmounts this component, which clears it.
  useEffect(() => {
    const deadline = performance.now() + HOT_SECONDS * 1000;
    setLeft(HOT_SECONDS);
    const id = setInterval(() => {
      const s = (deadline - performance.now()) / 1000;
      setLeft(Math.max(0, s));
      if (s <= 0) { clearInterval(id); end(null, 'timeout', `Time ran out. Top answers were ${top3}.`); }
    }, 100);
    input.current?.focus();
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round]);

  useEffect(() => {
    if (!hold) return;
    const t = setTimeout(() => setHold(null), 1500);
    return () => clearTimeout(t);
  }, [hold]);

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const v = value.trim();
    if (!v) return;
    const it = matchHot(list, v);
    if (it && got.some((g) => g.it.n === it.n)) { setHold(`Already used ${it.n}. Try another.`); setValue(''); return; }
    if (!it) return end(v, 'miss', `"${v}" wasn't on yesterday's most-read list. Top answers were ${top3}.`);
    const pts = hotPoints(list, it);
    correct(v, pts, () => { setGot((g) => [...g, { it, pts }]); setRound((r) => r + 1); setValue(''); });
    input.current?.focus();
  };

  return (
    <>
      <Folio pages={pages} points={points} />
      <Kicker>Section A: What's Hot</Kicker>
      <Headline>Round {round + 1}</Headline>
      <div className="border-t border-ink">
        <p className="mt-3.5 mb-3 font-serif text-[clamp(24px,6.4vw,34px)]/[1.15] font-bold">{HOT_QUESTIONS[cat]}</p>
        <form onSubmit={submit} autoComplete="off" className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
          <input
            ref={input}
            value={value}
            onChange={(e) => setValue(e.target.value)}
            aria-label="Your answer"
            placeholder="Type a name or title"
            autoCapitalize="words"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            maxLength={120}
            className="min-h-[50px] w-full rounded-[2px] border-[1.5px] border-ink bg-field px-3 font-serif text-[17px] text-ink"
          />
          <Button tone="primary">File</Button>
        </form>
        <div className="mt-3.5 mb-1.5 h-1 bg-line">
          <i className="block h-full origin-left bg-press" style={{ transform: `scaleX(${left / HOT_SECONDS})` }} />
        </div>
        <div className="min-h-5 font-sans text-[13px] text-mute" aria-live="polite">{hold ?? `${Math.ceil(left)} seconds`}</div>
        <ul className="mt-3 mb-0 flex list-none flex-wrap gap-1.5 p-0 font-sans text-[13px]">
          {got.map(({ it, pts }) => (
            <li key={it.n} title={tierFor(pts).name} className="border border-line bg-field px-[9px] py-[3px]"><b className="text-ok">✓</b> {it.n} · {tierFor(pts).icon} +{pts}</li>
          ))}
        </ul>
      </div>
    </>
  );
}
