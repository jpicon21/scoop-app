// Orchestrates one day's edition: which section is open, which (if any) is mid-run,
// and the current run's answers, page count and points. Gameplay lives in each section's component.
import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MODE_IDS, type Edition, type Mode, type RunEnd, type RunLog } from '../../shared/types';
import { hasSpikes, replay } from '../../shared/game';
import { clearResults, getResults, setLog, setResult, useLogs, useResults } from '../lib/results';
import { getPlayer, usePlayer } from '../lib/player';
import { myRunsQuery, useSubmitRun } from '../lib/api';
import { editionShareText } from '../lib/share';
import { SectionTabs } from '../components/SectionTabs';
import { ShareCard } from '../components/ShareCard';
import { Footer } from '../components/Footer';
import { PageTurnProvider, usePageTurn } from './pageTurn';
import { Intro } from './Intro';
import { Filed } from './Filed';
import { HotGame } from './HotGame';
import { PulseGame } from './PulseGame';
import { SpikeGame } from './SpikeGame';
import type { RunProps } from './types';

const RUNNERS: Record<Mode, (p: RunProps) => React.ReactNode> = { hot: HotGame, pulse: PulseGame, spike: SpikeGame };

const PAGE_CLASS = 'page bg-paper grain pt-5 pr-4 pb-[22px] pl-[26px] md:pt-[30px] md:pr-[34px] md:pb-8 md:pl-11';

const DEV = import.meta.env.DEV || new URLSearchParams(location.search).has('dev');

export function Game({ edition }: { edition: Edition }) {
  const pageRef = useRef<HTMLElement>(null);
  const hostRef = useRef<HTMLDivElement>(null);
  return (
    <PageTurnProvider pageRef={pageRef} hostRef={hostRef}>
      <EditionView edition={edition} pageRef={pageRef} hostRef={hostRef} />
    </PageTurnProvider>
  );
}

interface LiveRun { mode: Mode; pages: number; points: number; answers: string[] }

function EditionView({ edition, pageRef, hostRef }: {
  edition: Edition;
  pageRef: React.RefObject<HTMLElement | null>;
  hostRef: React.RefObject<HTMLDivElement | null>;
}) {
  const { date } = edition;
  const turn = usePageTurn();
  const results = useResults(date);
  const logs = useLogs(date);
  const submit = useSubmitRun();
  const player = usePlayer();

  // Runs filed on another device (or before clearing this browser) come back from the server.
  // Replaying their answers rebuilds the same share log the original device saved.
  const { data: serverRuns } = useQuery({ ...myRunsQuery(date, player?.id ?? ''), enabled: !!player });
  useEffect(() => {
    if (!serverRuns) return;
    const local = getResults(date);
    for (const r of serverRuns) {
      if (local[r.mode] != null || live.current?.mode === r.mode) continue;
      try { setLog(date, r.mode, replay(edition, r.mode, r.answers, r.ended)); }
      catch { setLog(date, r.mode, { mode: r.mode, streak: r.streak, points: r.points, end: r.ended, entries: [] }); }
    }
  }, [serverRuns, date, edition]);

  const [current, setCurrent] = useState<Mode>(() => MODE_IDS.find((m) => getResults(date)[m] == null) ?? 'hot');
  const [playing, setPlaying] = useState<Mode | null>(null);
  const [run, setRun] = useState(0); // remounts the section component on each new run
  const [miss, setMiss] = useState<{ mode: Mode; text: string } | null>(null);
  const [score, setScore] = useState({ pages: 0, points: 0 });
  // Timers inside sections call end() from closures made earlier in the run; a ref keeps them current.
  const live = useRef<LiveRun | null>(null);

  /** Score the run with the same replay the server uses, save it, and submit it. */
  const file = (r: LiveRun, how: RunEnd): RunLog => {
    live.current = null;
    let log: RunLog;
    try { log = replay(edition, r.mode, r.answers, how); } catch {
      log = { mode: r.mode, streak: r.pages, points: r.points, end: how, entries: [] };
    }
    setLog(date, r.mode, log);
    if (getPlayer()) submit.mutate({ date, mode: r.mode, answers: r.answers, end: how });
    return log;
  };

  const open = (m: Mode, animate = true) => {
    if (live.current) file(live.current, 'quit'); // leaving mid-run files what you had
    const apply = () => { setPlaying(null); setCurrent(m); setMiss(null); };
    if (animate) turn(apply); else apply();
  };

  const start = (m: Mode) => turn(() => {
    live.current = { mode: m, pages: 0, points: 0, answers: [] };
    setResult(date, m, 0); // a run counts from the moment it starts: no restarting a bad one
    setScore({ pages: 0, points: 0 });
    setPlaying(m);
    setRun((r) => r + 1);
  });

  const correct: RunProps['correct'] = (answer, pts, update) => turn(() => {
    const r = live.current;
    if (!r) return;
    r.answers.push(answer);
    r.pages++;
    r.points += pts;
    setResult(date, r.mode, r.pages);
    setScore({ pages: r.pages, points: r.points });
    update?.();
  });

  const end: RunProps['end'] = (answer, how, text) => {
    const r = live.current;
    if (!r) return; // already filed, or the player left mid-run
    if (answer != null) r.answers.push(answer);
    const log = file(r, how);
    turn(() => { setPlaying(null); setScore({ pages: log.streak, points: log.points }); setMiss({ mode: r.mode, text }); });
  };

  const total = MODE_IDS.reduce((s, m) => s + (results[m] ?? 0), 0);
  const filedCount = MODE_IDS.filter((m) => results[m] != null && m !== playing).length;
  const nextUnread = MODE_IDS.find((m) => results[m] == null) ?? null;

  let body: React.ReactNode;
  if (playing === current) {
    const Runner = RUNNERS[current];
    body = <Runner key={run} edition={edition} pages={score.pages} points={score.points} correct={correct} end={end} />;
  } else if (results[current] != null) {
    body = <Filed mode={current} pages={results[current]} log={logs[current]} miss={miss?.mode === current ? miss.text : null} next={nextUnread} onNext={(m) => open(m)} />;
  } else {
    const canStart = current !== 'spike' || hasSpikes(edition.spike);
    body = <Intro mode={current} onStart={canStart ? () => start(current) : null} />;
  }

  return (
    <>
      <SectionTabs current={current} playing={playing} results={results} onOpen={(m) => open(m)} />
      <div className="relative mt-4 perspective-[2200px] perspective-origin-[35%_40%]">
        <section ref={pageRef} className={PAGE_CLASS}>{body}</section>
        <div ref={hostRef} className="contents" />
      </div>
      <ShareCard
        className="mt-[22px]"
        title="Today's edition"
        note={filedCount === 3 ? `All three sections filed: ${total} pages turned. New edition tomorrow.` : 'Play all three sections to file your edition.'}
        text={filedCount > 0 ? editionShareText(playing ? { ...results, [playing]: null } : results, logs) : null}
      />
      <Footer date={date} onReset={DEV ? () => { live.current = null; clearResults(date); open(current, false); } : undefined} />
    </>
  );
}
