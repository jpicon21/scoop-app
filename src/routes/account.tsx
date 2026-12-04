import { createFileRoute, Link } from '@tanstack/react-router';
import { Byline } from '../components/Byline';
import { HistoryTable } from '../components/HistoryTable';

export const Route = createFileRoute('/account')({ component: Account });

/** Your account: byline and sign-in, then every edition you've played. */
function Account() {
  return (
    <div className="page grid gap-6">
      <Byline />
      <div className="border-t border-ink pt-4"><HistoryTable /></div>
      <p className="m-0 font-sans text-[12px] text-mute"><Link to="/privacy" className="text-inherit">Privacy policy</Link></p>
    </div>
  );
}
