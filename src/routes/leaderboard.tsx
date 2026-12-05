import { createFileRoute, Link, useNavigate } from '@tanstack/react-router';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import { useState } from 'react';
import { MODE_IDS, type Board, type GameScore, type LeaderRow, type FriendsStanding, type Mode, type Sort, type Who } from '../../shared/types';
import { CAPS, PERFECT_BONUS, capFor, deskLadder, rankFor } from '../../shared/game';
import { fmt } from '../../shared/format';
import { editionQuery, leaderboardQuery, type StandingsParams } from '../lib/api';
import { usePlayer } from '../lib/player';
import { BOARD_NAME, MODES, modeInfo } from '../game/modes';
import { AdSlot } from '../components/AdSlot';

const pick = <T extends string>(v: unknown, allowed: readonly T[]): T | undefined =>
  allowed.includes(v as T) ? (v as T) : undefined;

// Today's edition only: you have to play today to be on it. Every param is optional in the URL.
export const Route = createFileRoute('/leaderboard')({
  validateSearch: (s: Record<string, unknown>): Partial<StandingsParams> => ({
    board: pick<Board>(s.board, ['edition', ...MODE_IDS]),
    sort: pick<Sort>(s.sort, ['points', 'streak']),
    who: pick<Who>(s.who, ['all', 'friends']),
  }),
  component: Leaderboard,
});

/** A section's level for that many points, on today's edition (a full day's until it's loaded). */
function useLevel() {
  const { data: edition } = useQuery(editionQuery);
  return (m: Mode, pts: number) => rankFor(pts, deskLadder(m, edition && !edition.practice ? edition : undefined));
}

/** Whether a player got every question right in both games today (the +150 edition). */
function usePerfectEdition() {
  const { data } = useQuery(editionQuery);
  const edition = data && !data.practice ? data : undefined;
  return (r: LeaderRow) => MODE_IDS.every((m) => { const g = r.games[m]; return !!g && g.right >= (edition ? capFor(edition, m) : CAPS[m]); });
}

/**
 * A row's bar: full length is the top player's score (or streak), in each game's color: What's Hot and Pulse side by
 * side. A perfect edition is all green, its +150 included. One game's board: just that one; by streak: Pulse's.
 */
function barOf(r: LeaderRow, board: Board, sort: Sort, lead: number, perfect: boolean): { id: string; color: string; share: number }[] {
  const of = (n: number) => n / (lead || 1);
  if (sort === 'streak') return [{ id: 'pulse', color: modeInfo('pulse').color, share: of(r.streak) }];
  if (board === 'edition' && perfect) return [{ id: 'perfect', color: 'var(--color-ok)', share: of(r.points) }];
  return (board === 'edition' ? MODES : [modeInfo(board)]).map((m) => ({ id: m.id, color: m.color, share: of(r.games[m.id]?.points ?? 0) }));
}

function Leaderboard() {
  const raw = Route.useSearch();
  const search: StandingsParams = { board: raw.board ?? 'edition', sort: raw.sort ?? 'points', who: raw.who ?? 'all' };
  const friendsOnly = search.who === 'friends';
  const navigate = useNavigate({ from: '/leaderboard' });
  const set = (patch: Partial<StandingsParams>) => navigate({ search: (prev) => ({ ...prev, ...patch }), replace: true });
  const player = usePlayer();
  const { data, isPending, isError, isPlaceholderData } = useQuery({ ...leaderboardQuery(search, player?.id), placeholderData: keepPreviousData });
  const [open, setOpen] = useState<string | null>(null);

  // The bars' full length: the top player's score (with any +150) or streak.
  const lead = Math.max(1, ...(data?.rows ?? []).map((r) => r[search.sort]));
  const me = data?.me ?? null;
  const meVisible = !!me && data!.rows.some((r) => r.username === me.username);
  const rowProps = (r: LeaderRow) => ({
    r, sort: search.sort, lead, me: r.username === player?.username, board: search.board,
    open: open === r.username, onToggle: () => setOpen((o) => (o === r.username ? null : r.username)),
  });

  return (
    // Title, your day and the column headers stay put; only the entries scroll.
    <section className="page flex min-h-0 flex-1 flex-col">
      {/* An ad at the top, as on the front page: on screen without scrolling to it, clear of the list. */}
      <AdSlot placement="board" className="-mt-1 mb-2 shrink-0" />
      {/* title, and your place on the board beneath */}
      <div className="flex items-center gap-3">
        <h1 className="m-0 font-display text-[26px] leading-none font-black">{BOARD_NAME}</h1>
      </div>
      <p className="mt-1 mb-0 font-sans text-[12px] text-mute">
        {me && <b className="mr-1.5 bg-press px-1.5 py-px text-[11px] text-paper tabular-nums">You're #{me.rank} of {fmt(data!.players)}{friendsOnly && ' among friends'}</b>}
        Today only · resets tomorrow
      </p>

      {/* a game or the total: everyone's board; Friends: the totals of just you and your friends */}
      <DaySquares row={me} board={friendsOnly ? 'friends' : search.board} friends={data?.friends ?? null}
        onPick={(b) => set(b === 'friends' ? { board: 'edition', who: 'friends' } : { board: b, who: 'all' })} className="mt-2.5 -mx-2.5 border-y border-ink" />

      <div className={`mt-3 flex min-h-0 flex-1 flex-col transition-opacity ${isPlaceholderData ? 'opacity-50' : ''}`}>
        {isPending ? (
          <p className="py-10 text-center italic text-mute">Tallying today's bylines…</p>
        ) : isError ? (
          <p className="py-10 text-center italic text-mute">The board couldn't be loaded. Try again in a moment.</p>
        ) : data.rows.length === 0 && friendsOnly ? (
          <p className="py-10 text-center italic text-mute">
            {!player ? <><Link to="/account" className="text-inherit">Create a byline</Link> to get a friend link and see how you rank among your friends.</>
              : !data.friends?.count ? <>No friends yet. Send them <Link to="/account" className="text-inherit">your friend link</Link>, on your Account page.</>
              : <>None of your friends have filed today yet.</>}
          </p>
        ) : data.rows.length === 0 ? (
          <p className="py-10 text-center italic text-mute">No one's filed today yet. Be the first on the board.</p>
        ) : (
          <div className="flex min-h-0 flex-1 flex-col">
            {/* column headers double as the sort control */}
            <div className="-mx-2.5 grid grid-cols-[32px_minmax(0,1fr)_56px_52px] items-end border-b-2 border-ink px-2.5 pb-1 font-sans text-[8px] font-medium tracking-[.12em] text-mute uppercase">
              <span>#</span>
              <span>Player</span>
              <SortHead active={search.sort === 'points'} onClick={() => set({ sort: 'points' })}>Points</SortHead>
              <SortHead active={search.sort === 'streak'} onClick={() => set({ sort: 'streak' })}>Streak</SortHead>
            </div>
            <ol className="-mx-2.5 mb-0 mt-0 min-h-0 flex-1 list-none overflow-y-auto p-0">
              {data.rows.map((r) => <Row key={r.username} {...rowProps(r)} />)}
            </ol>
            {me && !meVisible && (
              <div className="-mx-2.5 border-t-2 border-ink bg-paper"><Row {...rowProps(me)} /></div>
            )}
            {!me && player && <p className="mt-3 mb-0 font-sans text-xs text-mute">File a section today to get on the board.</p>}
            {friendsOnly && player && <p className="mt-3 mb-0 font-sans text-xs text-mute">Add friends with <Link to="/account" className="text-inherit">your friend link</Link>, on your Account page.</p>}
            {!player && <p className="mt-3 mb-0 font-sans text-xs text-mute"><Link to="/account" className="text-inherit">Create a byline</Link> to get on the board. Anything you've played today comes with you.</p>}
          </div>
        )}
      </div>

      <p className="mt-2 mb-0 font-sans text-[10px] text-mute">
        🗞️ +{PERFECT_BONUS} for a perfect edition · Streak = longest Pulse streak
      </p>
    </section>
  );
}

/** What a square picks: a game's board, everyone's totals, or the totals of just you and your friends. */
type Pick = Board | 'friends';

/**
 * A player's day as squares: each game's points, rank and level side by side, then the total under them. Under the
 * title it's your day, with your rank among your friends beside the total, and doubles as the board picker (tap a
 * square; the one showing is highlighted like a tab). In an opened row it's that player's day, read-only, the total
 * running across (whose friends they are isn't anyone else's to see).
 */
function DaySquares({ row, board, friends, onPick, className = '' }: { row: LeaderRow | null; board: Pick; friends?: FriendsStanding | null; onPick?: (b: Pick) => void; className?: string }) {
  const total = row?.total.points ?? 0;
  // Your place among your friends: nothing to rank against until you've added one.
  const rank = friends?.count ? friends.rank : null;
  const right = MODE_IDS.reduce((s, m) => s + (row?.games[m]?.right ?? 0), 0);
  const cell = (b: Pick, i: number) =>
    `@container min-w-0 px-2.5 py-1.5 text-left text-ink ${i % 2 ? 'border-l border-line' : ''} ${i >= 2 ? 'border-t border-line' : ''} ${i === 2 && !onPick ? 'col-span-2' : ''} ${onPick ? `cursor-pointer hover:bg-line/30 ${board === b ? 'bg-field shadow-[inset_0_-3px_0_var(--color-press)]' : ''}` : ''}`;
  const Square = ({ b, i, children }: { b: Pick; i: number; children: React.ReactNode }) => onPick
    ? <button type="button" role="tab" aria-selected={board === b} onClick={() => onPick(b)} className={cell(b, i)}>{children}</button>
    : <div className={cell(b, i)}>{children}</div>;
  return (
    <div role={onPick ? 'tablist' : undefined} aria-label={onPick ? 'Board' : undefined} className={`grid grid-cols-2 ${className}`}>
      {MODE_IDS.map((m, i) => <Square key={m} b={m} i={i}><GameCell m={m} g={row?.games[m]} /></Square>)}
      <Square b="edition" i={2}>
        <div className="truncate font-sans text-[10px] font-semibold tracking-[.1em] text-mute uppercase">Total</div>
        <div className="font-display text-[18px] leading-tight font-black tabular-nums">
          {row ? fmt(total) : '—'}{row && <span className="ml-1 font-sans text-[11px] font-semibold text-mute"><span className="font-normal">– </span>#{row.total.rank}<span className="font-normal">/{fmt(row.total.players)}</span></span>}
        </div>
        {/* like the games' squares: the day's newsroom title for the total (RANKS) and how many right */}
        <div className="font-sans text-[length:min(10.5px,6.2cqi)]/[1.3] tracking-[-.01em] whitespace-nowrap text-mute">{row ? <>{rankFor(total).name} · {right} right</> : 'Not on the board yet'}</div>
      </Square>
      {onPick && (
        // The info button sits over the square's corner, beside it in the page (a button can't hold another).
        <div className="relative grid min-w-0">
        <Square b="friends" i={3}>
          <div className="truncate font-sans text-[10px] font-semibold tracking-[.1em] text-mute uppercase">Friends</div>
          {/* your place among your friends by the day's total, like the other squares' ranks */}
          <div className="font-display text-[18px] leading-tight font-black tabular-nums" aria-label={rank ? `Number ${rank} of ${friends!.players} among friends` : undefined}>
            {rank ? <>#{rank}<span className="ml-1 font-sans text-[11px] font-normal text-mute">/{fmt(friends!.players)}</span></> : '—'}
          </div>
          <div className="font-sans text-[length:min(10.5px,6.2cqi)]/[1.3] tracking-[-.01em] whitespace-nowrap text-mute">
            {friends?.count ? <>{fmt(friends.count)} {friends.count === 1 ? 'friend' : 'friends'}{!rank && ' · not filed'}</> : 'Add friends in Account'}
          </div>
        </Square>
        <FriendsInfo />
        </div>
      )}
    </div>
  );
}

/** The ⓘ on the Friends square: tap it for how friends are added (your friend link, on the Account page). */
function FriendsInfo() {
  const [open, setOpen] = useState(false);
  return (
    <span className="absolute top-1 right-1.5" onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false); }}>
      <button type="button" aria-label="How to add friends" aria-expanded={open} onClick={() => setOpen((o) => !o)}
        className="grid size-5 cursor-pointer place-items-center rounded-full border border-mute bg-transparent font-serif text-[11px] leading-none font-bold text-mute italic hover:border-ink hover:text-ink">i</button>
      {open && (
        <span role="note" className="absolute top-full right-0 z-10 mt-1 block w-52 border border-ink bg-paper p-2 font-sans text-[12px]/[1.35] text-ink shadow-[2px_2px_0_var(--color-line)]">
          Add friends on your <Link to="/account" className="font-semibold text-inherit">Account page</Link>: send them your friend link, and when they open it you're on each other's Friends board.
        </span>
      )}
    </span>
  );
}

function GameCell({ m, g }: { m: Mode; g: GameScore | undefined }) {
  const level = useLevel();
  const t = g ? level(m, g.points) : null;
  return (
    <>
      <div className="truncate font-sans text-[10px] font-semibold tracking-[.1em] text-mute uppercase"><span className="emoji-shadow">{modeInfo(m).icon}</span> {modeInfo(m).nm}</div>
      <div className="font-display text-[18px] leading-tight font-black tabular-nums">
        {g ? fmt(g.points) : '—'}{g && <span className="ml-1 font-sans text-[11px] font-semibold text-mute"><span className="font-normal">– </span>#{g.rank}<span className="font-normal">/{fmt(g.players)}</span></span>}
      </div>
      {/* one line always: the size follows the square's width (the longest, "Jameson – Editor-in-Chief · 10 right", just fits) */}
      <div className="font-sans text-[length:min(10.5px,6.2cqi)]/[1.3] tracking-[-.01em] whitespace-nowrap text-mute">{t ? <>{t.name}{t.note && <> – <i>{t.note}</i></>} · {g!.right} right</> : 'Not filed'}</div>
    </>
  );
}

/** A column header that sorts the board, flush right over its numbers; the one in use is bold (no arrow, so it never wraps). */
function SortHead({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button onClick={onClick} aria-pressed={active}
      className={`-mr-[.12em] cursor-pointer justify-self-end text-right font-sans text-[8px] tracking-[.12em] whitespace-nowrap uppercase ${active ? 'font-extrabold text-ink' : 'font-medium text-mute hover:text-ink'}`}>
      {children}
    </button>
  );
}

function Row({ r, me, sort, lead, open, onToggle, board }: { r: LeaderRow; me: boolean; sort: Sort; lead: number; open: boolean; onToggle: () => void; board: Board }) {
  const perfectEdition = usePerfectEdition()(r);
  const bar = barOf(r, board, sort, lead, perfectEdition);
  const podium = r.rank <= 3;
  const played = MODES.filter((m) => r.games[m.id]);
  return (
    <li className={`border-b border-line ${me ? 'bg-field' : ''}`}>
      <button type="button" aria-expanded={open} onClick={onToggle}
        className="grid w-full cursor-pointer grid-cols-[32px_minmax(0,1fr)_56px_52px] items-center px-2.5 py-2 text-left text-ink hover:bg-line/30">
        <span className={`font-display leading-none font-black tabular-nums ${podium ? 'text-xl text-press' : 'text-base text-mute'}`}>{r.rank}</span>
        <span className="flex min-w-0 items-center gap-1.5 pr-2">
          <span className="min-w-0 flex-1">
            <span className="flex min-w-0 items-baseline gap-1.5">
              <span className={`truncate font-serif text-[14px] ${me ? 'font-bold text-press' : ''}`}>{r.username}</span>
              {/* the sections they filed today, at a glance */}
              <span className="shrink-0 text-[11px]" aria-label={`Played ${played.map((m) => m.nm).join(', ')}`}>
                {played.map((m, k) => <span key={m.id}>{k > 0 && <span className="mx-0.5 font-sans text-mute">·</span>}<span className="emoji-shadow">{m.icon}</span></span>)}
              </span>
              {/* every question right in both: the perfect edition's 🗞️, glowing green */}
              {perfectEdition && <span className="emoji-perfect shrink-0 text-[11px]" role="img" aria-label="Perfect edition">🗞️</span>}
            </span>
            {/* out of the top player's, in each section's color; a perfect edition all green */}
            <span className="mt-1 flex h-[4px] w-full bg-line" aria-hidden>
              {bar.map(({ id, color, share }) => <span key={id} className="block h-full" style={{ width: `${Math.min(1, share) * 100}%`, background: color }} />)}
            </span>
            {/* all sections: the day's newsroom title for the total (RANKS, up to Editor-in-Chief at 1,400) */}
            {board === 'edition' && (() => { const t = rankFor(r.points); return <span className="mt-0.5 block truncate font-sans text-[10px] leading-tight text-mute"><span className="emoji-shadow">{t.icon}</span> {t.name}</span>; })()}
          </span>
          {/* their day's squares: a caret pointing down, then right once open */}
          <svg aria-hidden viewBox="0 0 10 10" className={`size-2.5 shrink-0 text-mute transition-transform ${open ? '-rotate-90' : ''}`}>
            <path d="M2 3.5 5 6.5 8 3.5" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
          </svg>
        </span>
        <span className={`text-right font-sans text-[13px] tabular-nums ${sort === 'points' ? 'font-bold' : 'text-mute'}`}>{fmt(r.points)}</span>
        <span className={`text-right font-sans text-[13px] tabular-nums ${sort === 'streak' ? 'font-bold' : 'text-mute'}`}>{r.streak}</span>
      </button>
      {open && <DaySquares row={r} board={board} className="border-t border-line bg-field/60" />}
    </li>
  );
}
