import { Link } from '@tanstack/react-router';
import { localDate } from '../lib/format';

/** The source line at the foot of the page; the testing reset stays visible even when the line is cut short. */
export function Footer({ date, onReset }: { date: string; onReset?: () => void }) {
  return (
    <div className="mt-1 mb-1 flex items-baseline gap-2 font-sans text-[10px] text-mute">
      <p className="m-0 min-w-0 flex-1 truncate">
        Wikipedia page views from {localDate(date).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })} (<a className="text-inherit" href="https://wikimedia.org/api/rest_v1/">Wikimedia API</a>). Same edition for everyone.
      </p>
      <Link to="/privacy" className="shrink-0 text-inherit">Privacy</Link>
      {onReset && <button className="shrink-0 cursor-pointer underline" onClick={onReset}>Reset (testing)</button>}
    </div>
  );
}
