import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { HotMatch } from '../../shared/types';
import { HOT_NOUNS, HOT_QUESTIONS, HOT_SECONDS, TIMEOUT, capFor, hotStart, hotValue } from '../../shared/game';
import { checkHot } from '../lib/hotCheck';
import { Button } from '../components/ui';
import { Paper, type Story } from './Paper';
import type { RunProps } from './types';

/**
 * Name anything in the category from yesterday's most-read list; the category's #1 is The Scoop (75), and less
 * the further down it ranks. Keep guessing until the clock runs out: an answer that isn't on the list is
 * wiped, a misspelled one gets a nudge to fix it, and when time's up whatever is in the box is the answer.
 */
export function HotGame({ edition, answered, points, landed, answer, next }: RunProps) {
  // Initializer is pure (its own RNG), so StrictMode's double call can't skew the daily order.
  const [{ hot, order, sizes }] = useState(() => hotStart(edition));
  const cap = capFor(edition, 'hot');
  const [round, setRound] = useState(0);
  const [got, setGot] = useState<(Story & { n: string })[]>([]);
  const [left, setLeft] = useState(HOT_SECONDS);
  /** A nudge above the box: misspelled, not on the list, already used. */
  const [hint, setHint] = useState<string | null>(null);
  /** The answered question's result, shown until the player taps Next. */
  const [verdict, setVerdict] = useState<{ pts: number; text: string } | null>(null);
  const [value, setValue] = useState('');
  const input = useRef<HTMLInputElement>(null);

  const cat = order[round % order.length];
  const list = hot[cat], size = sizes[cat];
  const top3 = list.slice(0, 3).map((x) => x.n).join(', ');

  const valueRef = useRef('');
  valueRef.current = value;
  const usedAlready = (n: string) => got.some((g) => g.pts > 0 && g.n === n);

  /** Set once the question is answered, so a slow check and the clock can't both file it. */
  const settled = useRef(false);
  /** A guess is being checked: Enter waits for it. */
  const [checking, setChecking] = useState(false);
  const settle = (raw: string, label: string, pts: number, text: string, kicker = '') => {
    if (settled.current) return;
    settled.current = true;
    answer(raw, pts > 0, pts);
    setGot((g) => [...g, { n: label, label, kicker, pts }]);
    setVerdict({ pts, text });
    setHint(null);
  };
  const score = (raw: string, it: HotMatch) => {
    const pts = hotValue(it.rank, size), noun = HOT_NOUNS[cat] ?? 'the category';
    settle(raw, it.n, pts, `${it.n} is #${it.rank} in ${noun} on yesterday's list.`, `#${it.rank} in ${noun}`);
  };
  /** Time's up: whatever is in the box is the answer, judged the way the server replays it (small typos count). */
  const timeUp = async () => {
    const v = valueRef.current.trim();
    if (!v) return settle(TIMEOUT, 'Time ran out', 0, `Time's up. Top answers were ${top3}.`);
    const it = await checkHot(edition, cat, v).catch(() => null);
    if (it && !usedAlready(it.n)) return score(v, it);
    settle(v, v, 0, `Time's up. "${v}" ${it ? 'was already used' : "wasn't on yesterday's most-read list"}. Top answers were ${top3}.`);
  };
  const onNext = () => next(() => { settled.current = false; setRound((r) => r + 1); setValue(''); setVerdict(null); setHint(null); });

  // One countdown per question, stopped once it's answered.
  useEffect(() => {
    if (verdict || !landed) return;
    const deadline = performance.now() + HOT_SECONDS * 1000;
    setLeft(HOT_SECONDS);
    const id = setInterval(() => {
      const s = (deadline - performance.now()) / 1000;
      setLeft(Math.max(0, s));
      if (s <= 0) { clearInterval(id); timeUp(); }
    }, 100);
    input.current?.focus();
    return () => clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [round, verdict == null, landed]);


  // Enter: only an exact answer files it. Misspelled: a nudge, and the word stays. Not on the list: wiped.
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const v = value.trim();
    if (!v || verdict || checking) return;
    setChecking(true);
    const m = await checkHot(edition, cat, v).catch(() => undefined);
    setChecking(false);
    if (settled.current) return; // the clock ran out while we checked
    if (m === undefined) { setHint("Couldn't check that one. Try again."); return; }
    const it = m?.exact ? m : null;
    if (it && usedAlready(it.n)) { setHint(`Already used ${it.n}. Try another.`); setValue(''); return; }
    if (it) return score(v, it);
    if (m) { setHint(`"${v}" looks misspelled. Fix it and try again.`); return; }
    setHint(`"${v}" isn't on the list. Keep guessing.`);
    setValue('');
  };


  return (
    <Paper
      edition={edition}
      mode="hot"
      answered={answered}
      points={points}
      stories={got}
      headline={HOT_QUESTIONS[cat]}
      verdict={verdict && { ...verdict, last: answered >= cap, onNext }}
      controls={
        <>
          <div className="mb-2 flex items-center gap-3 font-sans text-[13px] text-mute" aria-live="polite">
            <div className="h-1 flex-1 bg-line">
              <i className="block h-full origin-left bg-press" style={{ transform: `scaleX(${left / HOT_SECONDS})` }} />
            </div>
            <span className="min-w-[9ch] text-right">{Math.ceil(left)} seconds</span>
          </div>
          {hint && <p role="status" className="hint-line m-0 mb-2 font-sans text-[14px] font-semibold">{hint}</p>}
          <form onSubmit={submit} autoComplete="off" className="grid grid-cols-[minmax(0,1fr)_auto] gap-2">
            <input
              ref={input}
              value={value}
              onChange={(e) => { setValue(e.target.value); if (hint) setHint(null); }}
              aria-label="Your answer"
              placeholder="Type a name or title"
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
