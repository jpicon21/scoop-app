import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from '@tanstack/react-query';
import { MODE_IDS } from '../../shared/types';
import { fmt, plural } from '../../shared/format';
import { historyQuery } from '../lib/api';
import { usePlayer } from '../lib/player';
import { localDate } from '../lib/format';
import { MODES } from '../game/modes';
import { Dek, Headline, Kicker } from '../components/ui';
import { GoogleAccount } from '../components/GoogleAccount';

export const Route = createFileRoute('/history')({ component: History });

function History() {
  const player = usePlayer();
  const { data, isPending, isError } = useQuery({ ...historyQuery(player?.id ?? ''), enabled: !!player });

  return (
    <section className="page mt-4 bg-paper grain pt-5 pr-4 pb-[22px] pl-[26px] md:pt-[30px] md:pr-[34px] md:pb-8 md:pl-11">
      <Kicker>The Archive</Kicker>
      <Headline>Your history</Headline>
      <Dek>Every edition you've played. Your daily streak counts editions in a row with at least one section played.</Dek>

      {player && !player.email && (
        <div className="mb-5 border border-ink bg-field p-3.5"><GoogleAccount compact /></div>
      )}

      {!player ? null : isPending ? (
        <p className="py-10 text-center italic text-mute">Pulling the back issues…</p>
      ) : isError ? (
        <p className="py-10 text-center italic text-mute">Your history couldn't be loaded. Try again in a moment.</p>
      ) : (
        <>
          <div className="grid grid-cols-2 gap-px border border-ink bg-ink md:grid-cols-4">
            <Stat label="Daily streak" value={`🔥 ${data.daily.current}`} sub={data.daily.current === 1 ? 'edition' : 'editions'} />
            <Stat label="Best daily streak" value={String(data.daily.best)} sub={data.daily.best === 1 ? 'edition' : 'editions'} />
            <Stat label="Total points" value={fmt(data.totals.points)} sub={`over ${plural(data.totals.days, 'day')}`} />
            <Stat label="Longest run" value={String(data.totals.bestStreak)} sub="right in a row" />
          </div>

          {data.days.length === 0 ? (
            <p className="py-10 text-center italic text-mute">No runs filed yet. Today's paper is waiting.</p>
          ) : (
            <table className="mt-5 w-full border-collapse font-sans text-sm">
              <thead>
                <tr className="border-b border-ink text-left text-xs text-mute">
                  <th className="py-2 font-semibold">Edition</th>
                  {MODES.map((m) => (
                    <th key={m.id} className="py-2 text-right font-semibold">
                      <span className="md:hidden">{m.letter}</span><span className="hidden md:inline">{m.nm}</span>
                    </th>
                  ))}
                  <th className="py-2 text-right font-semibold text-ink">Points</th>
                </tr>
              </thead>
              <tbody>
                {data.days.map((d) => (
                  <tr key={d.date} className="border-b border-line">
                    <td className="py-2.5 font-serif text-base">{localDate(d.date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</td>
                    {MODE_IDS.map((m) => {
                      const r = d.runs[m];
                      return (
                        <td key={m} className="py-2.5 text-right tabular-nums" title={r ? `Streak ${r.streak}, ${r.points} points` : 'Not played'}>
                          {r ? <>{r.streak}<span className="text-mute"> · {r.points}</span></> : <span className="text-line">–</span>}
                        </td>
                      );
                    })}
                    <td className="py-2.5 text-right font-semibold tabular-nums">{fmt(d.points)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <p className="mt-3 mb-0 font-sans text-xs text-mute">Each section shows streak · points.</p>
        </>
      )}
    </section>
  );
}

const Stat = ({ label, value, sub }: { label: string; value: string; sub: string }) => (
  <div className="bg-paper p-3">
    <div className="font-sans text-xs font-semibold text-mute">{label}</div>
    <div className="font-display text-3xl font-black">{value}</div>
    <div className="font-sans text-xs text-mute">{sub}</div>
  </div>
);
