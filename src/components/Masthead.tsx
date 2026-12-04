import { Link } from '@tanstack/react-router';
import { TopBar } from './TopBar';

const LAUNCH = new Date(2026, 11, 3);

/** The nameplate: menu note top-left, "The Daily Scoop." centred, the edition number top-right, one rule beneath. */
export function Masthead() {
  const now = new Date();
  const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const no = Math.max(1, Math.round((+today - +LAUNCH) / 864e5) + 1);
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
