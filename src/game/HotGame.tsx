import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { HotMatch } from '../../shared/types';
import { HOT_HELP, HOT_NOUNS, HOT_QUESTIONS, HOT_SECONDS, hotListName, TIMEOUT, capFor, hotStart, hotValue, partOf, suggests, typoOf } from '../../shared/game';
import { checkHot, useHotList } from '../lib/hotCheck';
import { AnswerBox, Countdown, DockHint } from './Dock';
import { Paper, type Story } from './Paper';
import type { RunProps } from './types';

/**
 * Name anything in the category from yesterday's most-read list; the category's #1 is The Scoop (75), and less
 * the further down it ranks. Keep guessing until the clock runs out: an answer that isn't on the list is
 * wiped, a misspelled one is corrected for you when it's 80% right or part of a longer name ("Did you mean") or else
 * gets a nudge to fix it,
 * and when time's up whatever is in the box is the answer.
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
  /** The whole category, for "Did you mean" (deep editions fetch it as the question comes up; the top answers until then). */
  const { list: all } = useHotList(edition, cat);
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
    settle(v, v, 0, `Time's up. "${v}" ${it ? 'was already used' : `wasn't ${hotListName(cat)}`}. Top answers were ${top3}.`);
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
    // At least 80% right, or part of a longer name in the category: the name is filled in for them to file. The server
    // only sees typos after the first two letters; the whole list catches the rest. Any other typo: a nudge.
    const typo = m && suggests(v, m.k) ? null : typoOf(all, v);
    const sug = m && suggests(v, m.k) ? m.n : typo && suggests(v, typo.k) ? typo.it.n : partOf(all, v)?.it.n;
    if (sug) {
      if (usedAlready(sug)) { setHint(`Already used ${sug}. Try another.`); setValue(''); return; }
      setValue(sug); setHint(`Did you mean "${sug}"?`); return;
    }
    if (m || typo) { setHint(`"${v}" looks misspelled. Fix it and try again.`); return; }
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
      deck={HOT_HELP[cat]}
      verdict={verdict && { ...verdict, last: answered >= cap, onNext }}
      controls={
        <>
          <Countdown left={left} total={HOT_SECONDS}><span className="inline-block min-w-[9ch]">{Math.ceil(left)} seconds</span></Countdown>
          <DockHint>{hint}</DockHint>
          <AnswerBox inputRef={input} value={value} onChange={(v) => { setValue(v); if (hint) setHint(null); }} onSubmit={submit} placeholder="Type a name or title" />
        </>
      }
    />
  );
}
