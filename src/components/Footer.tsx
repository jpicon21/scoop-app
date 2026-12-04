import { Link } from '@tanstack/react-router';
import { localDate } from '../lib/format';

/** The source line at the foot of the page (short enough to fit a phone); the testing reset stays visible even when the line is cut short. */
export function Footer({ date, onReset }: { date: string; onReset?: () => void }) {
  return (
    <div className="mt-1 mb-1 flex items-baseline gap-2 font-sans text-[10px] text-mute">
      <p className="m-0 min-w-0 flex-1 truncate">
        Source: <a className="text-inherit" href="https://dumps.wikimedia.org/other/pageview_complete/" target="_blank" rel="noreferrer">Wikipedia page views</a>, {localDate(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}
      </p>
      <Link to="/privacy" className="shrink-0 text-inherit">Privacy</Link>
      {onReset && <button className="shrink-0 cursor-pointer underline" onClick={onReset}>Reset (testing)</button>}
    </div>
  );
}
