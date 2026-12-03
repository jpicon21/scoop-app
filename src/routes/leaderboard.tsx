import { createFileRoute, Link } from '@tanstack/react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { MODE_IDS, type Board, type LeaderRow, type Mode, type Scope, type Sort } from '../../shared/types';
import { MIN_POINTS, MAX_POINTS, TIERS, tierRange } from '../../shared/game';
import { fmt } from '../../shared/format';
import { leaderboardQuery, type StandingsParams } from '../lib/api';
import { usePlayer } from '../lib/player';
import { localDate } from '../lib/format';
import { modeInfo } from '../game/modes';
import { Dek, Headline, Kicker } from '../components/ui';

const pick = <T extends string>(v: unknown, allowed: readonly T[]): T | undefined =>
  allowed.includes(v as T) ? (v as T) : undefined;

// Every param is optional in the URL (plain /leaderboard works); defaults are filled in below.
export const Route = createFileRoute('/leaderboard')({
  validateSearch: (s: Record<string, unknown>): Partial<StandingsParams> => ({
    scope: pick<Scope>(s.scope, ['day', 'all']),
    board: pick<Board>(s.board, ['edition', ...MODE_IDS]),
    sort: pick<Sort>(s.sort, ['points', 'streak']),
  }),
  component: Leaderboard,
});

const BOARDS: { id: Board; label: string }[] = [
  { id: 'edition', label: 'All sections' },
  ...MODE_IDS.map((m: Mode) => ({ id: m as Board, label: modeInfo(m).nm })),
];

function Leaderboard() {
  const raw = Route.useSearch();
  const search: StandingsParams = { scope: raw.scope ?? 'day', board: raw.board ?? 'edition', sort: raw.sort ?? 'points' };
  const player = usePlayer();
  const { data, isPending, isError, isPlaceholderData } = useQuery({ ...leaderboardQuery(search, player?.id), placeholderData: keepPreviousData });

  const dateLabel = data?.date ? localDate(data.date).toLocaleDateString('en-US', { month: 'long', day: 'numeric' }) : null;
  const meVisible = data?.me && data.rows.some((r) => r.rank === data.me!.rank && r.username === data.me!.username);

  return (
    <section className="page mt-4 bg-paper grain pt-5 pr-4 pb-[22px] pl-[26px] md:pt-[30px] md:pr-[34px] md:pb-8 md:pl-11">
      <Kicker>The Standings</Kicker>
      <Headline>Leaderboard</Headline>
      <Dek>
        Points add up across every right answer: harder answers are worth more, from {MIN_POINTS} to {MAX_POINTS}.
        Streak is your longest run of right answers in a row.
      </Dek>

      <ul className="mt-0 mb-4 flex list-none flex-wrap gap-x-4 gap-y-1 p-0 font-sans text-[13px]" aria-label="Point tiers">
        {[...TIERS].reverse().map((t) => (
          <li key={t.name}><span aria-hidden>{t.icon}</span> <b>{t.name}</b> <span className="text-mute">{tierRange(t)}</span></li>
        ))}
      </ul>

      <div className="grid gap-2 border-t border-ink pt-3">
        <Segmented label="When" options={[{ id: 'day', label: dateLabel ? `${dateLabel} edition` : 'Today' }, { id: 'all', label: 'All time' }]} value={search.scope} param="scope" />
        <Segmented label="Section" options={BOARDS} value={search.board} param="board" />
        <Segmented label="Rank by" options={[{ id: 'points', label: 'Points' }, { id: 'streak', label: 'Longest streak' }]} value={search.sort} param="sort" />
      </div>

      <div className={`mt-4 transition-opacity ${isPlaceholderData ? 'opacity-50' : ''}`}>
        {isPending ? (
          <p className="py-10 text-center italic text-mute">Tallying the standings…</p>
        ) : isError ? (
          <p className="py-10 text-center italic text-mute">The standings couldn't be loaded. Try again in a moment.</p>
        ) : data.rows.length === 0 ? (
          <p className="py-10 text-center italic text-mute">No runs filed here yet. Be the first on the board.</p>
        ) : (
          <>
            <table className="w-full border-collapse font-sans text-sm">
              <thead>
                <tr className="border-b border-ink text-left text-xs text-mute">
                  <th className="w-12 py-2 font-semibold">#</th>
                  <th className="py-2 font-semibold">Player</th>
                  <Th active={search.sort === 'points'}>Points</Th>
                  <Th active={search.sort === 'streak'}>Streak</Th>
                  {search.scope === 'all' && <Th className="hidden md:table-cell">Days</Th>}
                </tr>
              </thead>
              <tbody>
                {data.rows.map((r) => <Row key={r.username} r={r} me={r.username === player?.username} all={search.scope === 'all'} />)}
              </tbody>
              {data.me && !meVisible && (
                <tfoot className="border-t-2 border-ink">
                  <Row r={data.me} me all={search.scope === 'all'} />
                </tfoot>
              )}
            </table>
            <p className="mt-3 mb-0 font-sans text-xs text-mute">
              {fmt(data.players)} {data.players === 1 ? 'player' : 'players'}
              {!data.me && player && ' · File a run here to get on the board.'}
            </p>
          </>
        )}
      </div>
    </section>
  );
}

function Segmented<T extends string>({ label, options, value, param }: {
  label: string; options: { id: T; label: string }[]; value: T; param: keyof StandingsParams;
}) {
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <span className="w-16 font-sans text-xs font-semibold text-mute">{label}</span>
      <div className="flex flex-wrap gap-1.5">
        {options.map((o) => (
          <Link
            key={o.id}
            to="/leaderboard"
            search={(prev) => ({ ...prev, [param]: o.id })}
            replace
            aria-current={o.id === value ? 'true' : undefined}
            className={`rounded-[2px] border-[1.5px] px-2.5 py-1 font-sans text-[13px] font-semibold no-underline ${o.id === value ? 'border-ink bg-ink text-paper' : 'border-line text-ink hover:border-ink'}`}
          >
            {o.label}
          </Link>
        ))}
      </div>
    </div>
  );
}

const Th = ({ children, active, className = '' }: { children: React.ReactNode; active?: boolean; className?: string }) => (
  <th className={`py-2 text-right font-semibold ${active ? 'text-ink' : ''} ${className}`}>{children}</th>
);

function Row({ r, me, all }: { r: LeaderRow; me: boolean; all: boolean }) {
  const medal = r.rank <= 3 ? 'font-display text-lg font-black text-press' : 'text-mute';
  return (
    <tr className={`border-b border-line ${me ? 'bg-field font-semibold' : ''}`}>
      <td className={`py-2.5 ${medal}`}>{r.rank}</td>
      <td className="max-w-0 truncate py-2.5 font-serif text-base">@{r.username}{me && <span className="ml-2 font-sans text-xs text-press">you</span>}</td>
      <td className="py-2.5 text-right tabular-nums">{fmt(r.points)}</td>
      <td className="py-2.5 text-right tabular-nums">{r.streak}</td>
      {all && <td className="hidden py-2.5 text-right tabular-nums md:table-cell">{r.days}</td>}
    </tr>
  );
}
