import { Link } from '@tanstack/react-router';
import { localDate } from '../lib/format';
import { nextRelease } from '../../shared/day';

/**
 * The foot of the page (short enough to fit a phone): the edition's date with a link to where its data comes from (the
 * privacy page lists every source), when the next day starts in the player's own time (3:15 AM Eastern: 12:15 AM
 * Pacific), and the About, Contact and Privacy links; the testing reset stays visible even when the line is cut short.
 */
export function Footer({ date, onReset }: { date: string; onReset?: () => void }) {
  return (
    <footer className="mt-1 mb-1 flex items-baseline gap-2 font-sans text-[10px] text-mute">
      <p className="m-0 min-w-0 flex-1 truncate">
        <Link to="/privacy" hash="sources" className="text-inherit">Sources</Link>, {localDate(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
        {' · '}Resets {new Date(nextRelease()).toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' })}
      </p>
      <Link to="/about" className="shrink-0 text-inherit">About</Link>
      <Link to="/contact" className="shrink-0 text-inherit">Contact</Link>
      <Link to="/privacy" className="shrink-0 text-inherit">Privacy</Link>
      {onReset && <button className="shrink-0 cursor-pointer underline" onClick={onReset}>Reset (testing)</button>}
    </footer>
  );
}
