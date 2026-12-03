import { localDate } from '../lib/format';

export function Footer({ date, onReset }: { date: string; onReset?: () => void }) {
  return (
    <p className="mt-[18px] font-sans text-xs text-mute">
      Based on reads from {localDate(date).toLocaleDateString('en-US', { month: 'long', day: 'numeric' })}.{' '}
      Views are English Wikipedia page views from the <a className="text-inherit" href="https://wikimedia.org/api/rest_v1/">Wikimedia API</a>.
      {' '}Everyone gets the same edition each day.{' '}
      {onReset && <button className="cursor-pointer underline" onClick={onReset}>Reset today (testing)</button>}
    </p>
  );
}
