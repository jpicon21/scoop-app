// The day's totals, above the section tabs, with a Share for every section played today at once.
// (Each section's review has its own share too.)
import { useQuery } from '@tanstack/react-query';
import { MODE_IDS, type Edition } from '../../shared/types';
import { capFor, editionBonus, PERFECT_BONUS } from '../../shared/game';
import type { Logs, Results } from '../lib/results';
import { statsQuery } from '../lib/api';
import { rankCell } from '../components/Overview';
import { ShareButton } from '../components/ShareCard';
import { editionShareText } from '../lib/share';

/** Today's edition above the section tabs: points (in red), right answers, rank among today's players, sections played, and Share. */
export function EditionOverview({ edition, results, logs }: { edition: Edition; results: Results; logs: Logs }) {
  const filed = MODE_IDS.filter((m) => results[m] != null).length;
  const right = MODE_IDS.reduce((s, m) => s + (results[m] ?? 0), 0);
  const bonus = editionBonus({ hot: logs.hot?.end, pulse: logs.pulse?.end, spike: logs.spike?.end });
  const points = MODE_IDS.reduce((s, m) => s + (results[m] != null ? logs[m]?.points ?? 0 : 0), 0) + bonus;
  const cap = MODE_IDS.reduce((s, m) => s + capFor(edition, m), 0);
  const { data: stats } = useQuery(statsQuery(edition.date));
  const rank = rankCell(stats?.edition, stats?.binSize ?? 20, points).value;

  // Nothing played yet today: a welcome in place of the tally.
  if (!filed) return (
    <div className="-mx-2 py-2">
      <p className="m-0 font-serif text-[17px] leading-tight font-bold">Welcome to The Daily Scoop.</p>
      <p className="m-0 mt-0.5 font-serif text-[14px] leading-snug text-ink/80">
        Choose a game and go for the highest score. There are three to choose from below, and a new edition every day.
      </p>
    </div>
  );

  const played = MODE_IDS.filter((m) => results[m] != null).map((mode) => ({ mode, log: logs[mode] }));
  return (
    // the title, then the stats under it; nearer the left edge than the page's gutter (like the sections), Share at the right
    <div className="-ml-2 flex min-h-[46px] items-center gap-3 py-1.5">
      <div className="min-w-0 flex-1 font-sans text-[12.5px] leading-snug">
        <b className="block font-serif text-[15px]">The Daily Scoop</b>
        <b className="text-press">{points} pts</b> · <span className="text-[9.5px] align-[1px]">✅</span> {right}/{cap}{bonus ? ` · 🗞️ +${PERFECT_BONUS}` : ''}{rank !== '—' ? <> · {rank}</> : null} · {filed}/3 played
      </div>
      <ShareButton word text={editionShareText(edition.date, played, points, bonus)} label="Share today's edition" />
    </div>
  );
}
