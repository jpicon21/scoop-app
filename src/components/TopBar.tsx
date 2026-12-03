import { Link } from '@tanstack/react-router';
import { usePlayer } from '../lib/player';

const link = 'text-mute no-underline hover:text-ink [&.active]:font-semibold [&.active]:text-ink';

export function TopBar() {
  const player = usePlayer();
  return (
    <nav aria-label="Site" className="flex items-center justify-between gap-3 pb-2 font-sans text-[13px]">
      <div className="flex gap-3 md:gap-4">
        <Link to="/" className={link} activeOptions={{ exact: true }}>Today's paper</Link>
        <Link to="/leaderboard" className={link}>Leaderboard</Link>
        <Link to="/history" className={link}>History</Link>
      </div>
      <Link to="/settings" className={`${link} truncate`}>{player ? `@${player.username}` : 'Settings'}</Link>
    </nav>
  );
}
