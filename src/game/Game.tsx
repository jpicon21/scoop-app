// The home screen for one day's edition: section tabs, the newsroom ladder, and the open section's
// how-to (with "Let's play") or its filed overview. Playing happens full screen on the same desk (PlayScene), with no route change.
import { useEffect, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MODE_IDS, type Edition, type Mode } from '../../shared/types';
import { replay, resolverFromHits } from '../../shared/game';
import { clearResults, getLogs, getResults, setLog, useLogs, useResults } from '../lib/results';
import { getPlayer, usePlayer } from '../lib/player';
import { myRunsQuery, unsentRuns, useFileRun, useSubmitRun } from '../lib/api';
import { SectionTabs } from '../components/SectionTabs';
import { Footer } from '../components/Footer';
import { Intro } from './Intro';
import { Filed } from './Filed';
import { EditionOverview } from './EditionOverview';
import { fileRun, getLive, startRun, takeFocus } from './run';
import { PlayScene, setHomeSlide } from './PlayScene';
import { PlayWithoutByline, askBeforePlaying } from './PlayWithoutByline';
import { AdSlot } from '../components/AdSlot';

const DEV = import.meta.env.DEV || new URLSearchParams(location.search).has('dev');

export function Game({ edition }: { edition: Edition }) {
  const { date } = edition;
  const results = useResults(date);
  const logs = useLogs(date);
  const submit = useSubmitRun();
  const file = useFileRun();
  const player = usePlayer();

  const [playing, setPlaying] = useState<Mode | null>(null);
  const [asking, setAsking] = useState<Mode | null>(null);
  /** "Let's play": the front page slides away and the section's blank paper slides in. */
  const start = (m: Mode) => { startRun(edition, m); setHomeSlide('out'); setPlaying(m); };
  /** Without a byline, the first time: offer to create one before playing. */
  const play = (m: Mode) => (askBeforePlaying(!!getPlayer()) && !edition.practice ? setAsking(m) : start(m));
  useEffect(() => () => setHomeSlide(null), []);

  // A run left mid-way (e.g. the page was left while playing) is filed with what it had, and runs that never
  // reached the server (offline, closed tab) are sent again.
  useEffect(() => {
    const p = getPlayer();
    if (getLive()?.date === date) {
      const body = fileRun(edition);
      if (body && !edition.practice) file(body);
    }
    if (p && !edition.practice) for (const b of unsentRuns(p.id)) submit.mutate(b);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Runs filed on another device (or before clearing this browser) come back from the server.
  // Replaying their answers rebuilds the same share log the original device saved.
  const { data: serverRuns } = useQuery({ ...myRunsQuery(date, player?.id ?? ''), enabled: !!player });
  useEffect(() => {
    if (!serverRuns) return;
    const local = getResults(date), localLogs = getLogs(date);
    for (const r of serverRuns) {
      if (!MODE_IDS.includes(r.mode)) continue; // a retired game's run (Spike Watch)
      // Skip runs already here, unless their log predates per-question review options, or the server has rescored
      // the run since (a scoring change: scripts/rescore.ts).
      const l = localLogs[r.mode];
      const stale = !!l && (l.right == null || l.entries.some((e) => !e.opts) || l.points !== r.points);
      if ((local[r.mode] != null && !stale) || getLive()?.mode === r.mode) continue;
      try { setLog(date, r.mode, replay(edition, r.mode, r.answers, r.hits ? resolverFromHits(edition, r.answers, r.hits) : undefined)); }
      catch { setLog(date, r.mode, { mode: r.mode, streak: r.streak, right: r.correct, points: r.points, end: r.ended, entries: [] }); }
    }
  }, [serverRuns, date, edition]);

  // Back from a filed section: show its overview. Otherwise the first section not yet played.
  const [current, setCurrent] = useState<Mode>(() => takeFocus() ?? MODE_IDS.find((m) => getResults(date)[m] == null) ?? 'hot');
  useEffect(() => { scrollTo(0, 0); }, []);

  const points = Object.fromEntries(MODE_IDS.map((m) => [m, results[m] != null ? logs[m]?.points ?? 0 : null])) as Record<Mode, number | null>;

  let body: React.ReactNode;
  if (results[current] != null) {
    body = <Filed edition={edition} mode={current} log={logs[current]} />;
  } else {
    body = <Intro mode={current} onStart={() => play(current)} />;
  }

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      {/* An ad right under the masthead: always on screen without scrolling to it, and out of the way of the section.
          Off while a section is played (the play screen would cover it). */}
      {!playing && <AdSlot placement="front" className="shrink-0 pt-1.5 pb-1" />}
      {/* Edge to edge like the masthead; everything under it sits inside the page's gutter. */}
      {edition.practice && (
        <p role="status" className="m-0 mt-1.5 border border-press px-2 py-1 font-sans text-[12px] leading-snug text-press">
          Today's edition couldn't be loaded, so this is a practice paper: scores won't count.{' '}
          <button className="cursor-pointer font-semibold underline" onClick={() => location.reload()}>Try again</button>
        </p>
      )}
      <EditionOverview edition={edition} results={results} logs={logs} />
      <div className="-mx-[var(--gutter)] border-t border-ink"><SectionTabs edition={edition} current={current} results={results} points={points} onOpen={setCurrent} /></div>
      {/* Out to the paper's edges, with a narrow margin inside (narrower than the page's gutter, so the charts and
          keys get nearly the full width); the rules' story (Intro) runs through that margin, edge to edge. */}
      <section className="-mx-[var(--gutter)] flex min-h-0 flex-1 flex-col overflow-y-auto px-[calc(var(--gutter)-8px)] pt-2.5">{body}</section>
      <Footer date={date} onReset={DEV ? () => { clearResults(date); setCurrent('hot'); } : undefined} />
      {asking && <PlayWithoutByline onPlay={() => { setAsking(null); start(asking); }} onClose={() => setAsking(null)} />}
      {playing && <PlayScene edition={edition} mode={playing} onDone={() => { setCurrent(playing); setPlaying(null); }} />}
    </div>
  );
}
