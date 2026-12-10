import { createRootRouteWithContext, Outlet } from '@tanstack/react-router';
import { useQueryClient, type QueryClient } from '@tanstack/react-query';
import { useEffect } from 'react';
import { nextRelease } from '../../shared/day';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { TanStackRouterDevtools } from '@tanstack/react-router-devtools';
import { Masthead } from '../components/Masthead';
import { DeskDecor } from '../components/DeskDecor';
import { SideAds } from '../components/SideAds';

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: Root,
});

/** At 3:30 AM Eastern the new day goes live: a page left open fetches it then (a few seconds after, for clock drift). */
function useNewDay() {
  const qc = useQueryClient();
  useEffect(() => {
    let t: ReturnType<typeof setTimeout>;
    const arm = () => {
      t = setTimeout(() => { for (const k of ['edition', 'leaderboard', 'stats']) qc.invalidateQueries({ queryKey: [k] }); arm(); }, Math.min(nextRelease() - Date.now() + 5000, 2 ** 31 - 1));
    };
    arm();
    return () => clearTimeout(t);
  }, [qc]);
}

function Root() {
  useNewDay();
  return (
    <>
      <DeskDecor />
      <SideAds />
      {/* The whole site is one thick newspaper folded in half, lying on the editor's desk: everything
          sits above the fold, sized to the screen (long pages like the leaderboard scroll inside it). */}
      <main className="site-main mx-auto flex h-dvh max-w-[440px] flex-col">
        <div className="newspaper home-paper flex min-h-0 flex-1 flex-col bg-paper grain">
          <Masthead />
          <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-[var(--gutter)]">
            <Outlet />
          </div>
        </div>
      </main>
      {import.meta.env.DEV && (
        <>
          <ReactQueryDevtools buttonPosition="bottom-left" />
          <TanStackRouterDevtools position="bottom-right" />
        </>
      )}
    </>
  );
}
