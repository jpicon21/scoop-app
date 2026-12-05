import { Link } from '@tanstack/react-router';
import { TopBar } from './TopBar';
import { useQuery } from '@tanstack/react-query';
import { issueNo } from '../lib/format';
import { editionQuery } from '../lib/api';
import { releasedDate } from '../../shared/day';

/** The nameplate: menu note top-left, "The Daily Scoop." centred, the edition number top-right, one rule beneath. */
export function Masthead() {
  const { data } = useQuery(editionQuery);
  // The edition being served (until it loads, the one that's out by the clock).
  const no = issueNo(data && !data.practice ? data.date : releasedDate());
  return (
    <header className="relative border-b-2 border-ink px-[var(--gutter)]">
      <TopBar />
      <h1 className="masthead m-0 pt-1.5 pb-1 text-center font-display font-black md:pt-2">
        <Link to="/" aria-label="The Daily Scoop: today's paper" className="inline-block text-ink no-underline">
        <span className="block font-serif text-[11px] font-bold tracking-[.45em] uppercase md:text-[13px]">The</span>
        <span className="block text-[clamp(32px,8.6vw,50px)]/[.92] tracking-[-.015em]">Daily Scoop<span className="text-press">.</span></span>
        </Link>
      </h1>
      <span className="absolute top-2.5 right-[var(--gutter)] font-sans text-[10px] text-mute md:top-3.5 md:text-[11px]">Vol. I, No. {no}</span>
    </header>
  );
}
