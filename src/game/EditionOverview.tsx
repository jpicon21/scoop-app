// The day's totals, above the section tabs, with a Share for every section played today at once.
// (Each section's review has its own share too.)
import { lazy, Suspense, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MODE_IDS, type Edition } from '../../shared/types';
import { capFor, editionBonus, hasStreak, PERFECT_BONUS, rankFor, tierFor } from '../../shared/game';
import type { Logs, Results } from '../lib/results';
import { statsQuery } from '../lib/api';
import { rankCell } from '../components/Overview';
import { ShareMenu } from './ShareMenu';
import { editionShareText } from '../lib/share';
import { issueNo, localDate } from '../lib/format';
import { usePlayer } from '../lib/player';
import { modeInfo } from './modes';
import type { VideoData } from '../video/pages';

// The share video (and the 3D library it's drawn with) loads only when a player asks for one.
const VideoDialog = lazy(() => import('../video/VideoDialog'));

/** Today's edition above the section tabs: points (in red), right answers, rank among today's players, sections played, and Share. */
export function EditionOverview({ edition, results, logs }: { edition: Edition; results: Results; logs: Logs }) {
  const filed = MODE_IDS.filter((m) => results[m] != null).length;
  const right = MODE_IDS.reduce((s, m) => s + (results[m] ?? 0), 0);
  const bonus = editionBonus({ hot: logs.hot?.end, pulse: logs.pulse?.end });
  const points = MODE_IDS.reduce((s, m) => s + (results[m] != null ? logs[m]?.points ?? 0 : 0), 0) + bonus;
  const cap = MODE_IDS.reduce((s, m) => s + capFor(edition, m), 0);
  const { data: stats } = useQuery(statsQuery(edition.date));
  const rank = rankCell(stats?.edition, stats?.binSize ?? 20, points).value;
  const player = usePlayer();
  const [video, setVideo] = useState<VideoData | null>(null);
  const [menu, setMenu] = useState(false);

  // Nothing played yet today: a welcome in place of the tally.
  if (!filed) return (
    <div className="-mx-2 py-2">
      <p className="m-0 font-serif text-[17px] leading-tight font-bold">Welcome to The Daily Scoop.</p>
      <p className="m-0 mt-0.5 font-serif text-[14px] leading-snug text-ink/80">
        Choose a game and go for the highest score. There are two to choose from below, and a new edition every day.
      </p>
    </div>
  );

  const played = MODE_IDS.filter((m) => results[m] != null).map((mode) => ({ mode, log: logs[mode] }));
  const shareText = editionShareText(edition.date, played, points, bonus);
  /** What the share video prints: the same spoiler-free tally as the text share. */
  const videoData = (): VideoData => ({
    issue: `Vol. I, No. ${issueNo(edition.date)}`,
    date: localDate(edition.date).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' }),
    byline: player?.username,
    points, bonus,
    title: rankFor(points),
    rank: typeof rank === 'string' && rank !== '—' ? rank : undefined,
    sections: played.map(({ mode, log }) => ({
      name: modeInfo(mode).nm, points: log?.points ?? 0, right: results[mode] ?? 0, of: capFor(edition, mode),
      icons: (log?.entries ?? []).map((e) => (e.ok ? tierFor(e.pts).icon : '❌')),
      streak: hasStreak(mode) ? log?.streak ?? 0 : undefined,
    })),
  });
  return (
    // the title, then the stats under it; nearer the left edge than the page's gutter (like the sections), Share at the right
    <div className="-ml-2 flex min-h-[46px] items-center gap-3 py-1.5">
      <div className="min-w-0 flex-1 font-sans text-[12.5px] leading-snug">
        <b className="block font-serif text-[15px]">Today's edition</b>
        <b className="text-press">{points} pts</b> · <span className="text-[9.5px] align-[1px]">✅</span> {right}/{cap}{bonus ? ` · 🗞️ +${PERFECT_BONUS}` : ''}{rank !== '—' ? <> · {rank}</> : null} · {filed}/{MODE_IDS.length} played
      </div>
      {/* one Share: it asks whether to send the video or the text */}
      <button type="button" aria-label="Share today's edition" title="Share today's edition" onClick={() => setMenu(true)}
        className="inline-flex h-6 shrink-0 cursor-pointer items-center rounded-[2px] border-[1.5px] border-ink bg-transparent px-2 font-sans text-[12px] font-semibold text-ink hover:bg-ink hover:text-paper">
        Share
      </button>
      {menu && <ShareMenu text={shareText} onVideo={() => { setMenu(false); setVideo(videoData()); }} onClose={() => setMenu(false)} />}
      {video && <Suspense fallback={null}><VideoDialog data={video} text={shareText} onClose={() => setVideo(null)} /></Suspense>}
    </div>
  );
}
