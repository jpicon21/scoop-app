// Every edition you've played, on the Account page.
import { useQuery } from '@tanstack/react-query';
import { MODE_IDS, type HistoryDay } from '../../shared/types';
import { editionBonus } from '../../shared/game';
import { fmt, plural } from '../../shared/format';
import { editionQuery, historyQuery } from '../lib/api';
import { useLogs } from '../lib/results';
import { usePlayer } from '../lib/player';
import { localDate } from '../lib/format';
import { MODES } from '../game/modes';
import { Dek } from './ui';

export function HistoryTable() {
  const player = usePlayer();
  const { data, isPending, isError } = useQuery({ ...historyQuery(player?.id ?? ''), enabled: !!player });
  const { data: edition } = useQuery(editionQuery);
  const logs = useLogs(edition?.date ?? '');

  // Today's edition from this device, so it shows up straight away (even mid-edition, or before the
  // server has it). It replaces the server's row for today.
  const today: HistoryDay | null = (() => {
    if (!edition || !MODE_IDS.some((m) => logs[m])) return null;
    const d: HistoryDay = { date: edition.date, runs: {}, points: 0, pages: 0, bonus: 0 };
    for (const m of MODE_IDS) {
      const l = logs[m];
      if (!l) continue;
      d.runs[m] = { streak: l.streak, correct: l.right, points: l.points, ended: l.end };
      d.points += l.points; d.pages += l.right;
    }
    d.bonus = editionBonus({ hot: d.runs.hot?.ended, pulse: d.runs.pulse?.ended, spike: d.runs.spike?.ended });
    d.points += d.bonus;
    return d;
  })();
  const days = data ? [...(today ? [today] : []), ...data.days.filter((d) => d.date !== today?.date)] : today ? [today] : [];

  return (
    <section>
      <h2 className="m-0 font-serif text-xl font-bold">Your history</h2>
      <Dek>Every edition you've played. Your daily streak counts editions in a row with at least one section played.</Dek>

      {!player ? (
        <p className="py-6 text-center italic text-mute">Create a byline above to keep a history of your editions.</p>
      ) : isPending ? (
        <p className="py-10 text-center italic text-mute">Pulling the back issues…</p>
      ) : isError ? (
        <p className="py-10 text-center italic text-mute">Your history couldn't be loaded. Try again in a moment.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-px border border-ink bg-ink md:grid-cols-4">
            <Stat label="Daily streak" value={`🔥 ${data.daily.current}`} sub={data.daily.current === 1 ? 'edition' : 'editions'} />
            <Stat label="Best daily streak" value={String(data.daily.best)} sub={data.daily.best === 1 ? 'edition' : 'editions'} />
            <Stat label="Total points" value={fmt(data.totals.points)} sub={`over ${plural(data.totals.days, 'day')}`} />
            <Stat label="Longest Pulse streak" value={String(data.totals.bestStreak)} sub="right in a row" />
          </div>

          {days.length === 0 ? (
            <p className="py-10 text-center italic text-mute">No runs filed yet. Today's paper is waiting.</p>
          ) : (
            <table className="mt-5 w-full border-collapse font-sans text-sm">
              <thead>
                <tr className="border-b border-ink text-left text-xs text-mute">
                  <th className="py-2 font-semibold">Edition</th>
                  {MODES.map((m) => (
                    <th key={m.id} className="py-2 text-right font-semibold">
                      <span className="md:hidden" title={m.nm}>{m.icon}</span><span className="hidden md:inline">{m.icon} {m.nm}</span>
                    </th>
                  ))}
                  <th className="py-2 text-right font-semibold text-ink">Points</th>
                </tr>
              </thead>
              <tbody>
                {days.map((d) => (
                  <tr key={d.date} className="border-b border-line">
                    <td className="py-2.5 font-serif text-base">
                      {d.date === edition?.date ? <b>Today</b> : localDate(d.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
                    </td>
                    {MODE_IDS.map((m) => {
                      const r = d.runs[m];
                      return (
                        <td key={m} className="py-2.5 text-right tabular-nums" title={r ? `${r.correct ?? '?'} right, ${r.points} points` : 'Not played'}>
                          {r ? <>{r.points}{r.correct != null && <span className="text-mute"> · {r.correct}✓</span>}</> : <span className="text-line">–</span>}
                        </td>
                      );
                    })}
                    <td className="py-2.5 text-right font-semibold tabular-nums">{fmt(d.points)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="mt-3 mb-0 font-sans text-xs text-mute">Each section shows points · right answers. Today fills in as you file each section.</p>
        </>
      )}
    </section>
  );
}

const Stat = ({ label, value, sub }: { label: string; value: string; sub: string }) => (
  <div className="bg-paper p-3">
    <div className="font-sans text-xs font-semibold text-mute">{label}</div>
    <div className="font-display text-2xl font-black">{value}</div>
    <div className="font-sans text-xs text-mute">{sub}</div>
  </div>
);
