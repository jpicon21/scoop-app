import { createFileRoute } from '@tanstack/react-router';
import { useSuspenseQuery } from '@tanstack/react-query';
import { editionQuery } from '../lib/api';
import { Game } from '../game/Game';

export const Route = createFileRoute('/')({
  loader: ({ context }) => context.queryClient.ensureQueryData(editionQuery),
  pendingComponent: () => <p className="py-15 text-center italic text-mute">Printing today's edition…</p>,
  component: Today,
});

function Today() {
  const { data: edition } = useSuspenseQuery(editionQuery);
  return <Game edition={edition} />;
}
