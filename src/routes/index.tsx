import { createFileRoute } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { editionQuery } from '../lib/api';
import { Game } from '../game/Game';
import { NoEdition } from '../components/NoEdition';
import { dayMissing } from '../../shared/day';
import type { Edition } from '../../shared/types';

export const Route = createFileRoute('/')({
  loader: ({ context }) => context.queryClient.ensureQueryData(editionQuery),
  pendingComponent: () => <p className="py-15 text-center italic text-mute">Printing today's edition…</p>,
  component: Today,
});

/**
 * Whether today has no edition: the newest one is an earlier day's (the built-in sample doesn't count: it's no
 * day's). Local dev rarely has today's, so there it's only shown when asked for (?down).
 */
const missing = (e: Edition) => (import.meta.env.DEV ? new URLSearchParams(location.search).has('down') : !e.sample && dayMissing(e.date));

function Today() {
  // On a day without an edition, keep looking: a late one shows up without a reload.
  const { data: edition } = useSuspenseQuery({ ...editionQuery, refetchInterval: (q) => (q.state.data && missing(q.state.data) ? 5 * 60e3 : false) });
  return missing(edition) ? <NoEdition date={edition.date} /> : <Game edition={edition} />;
}
