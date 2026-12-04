import { createRootRouteWithContext, Outlet, useRouterState } from '@tanstack/react-router';
import type { QueryClient } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { TanStackRouterDevtools } from '@tanstack/react-router-devtools';
import { Masthead } from '../components/Masthead';
import { Onboarding } from '../components/Onboarding';
import { DeskDecor } from '../components/DeskDecor';
import { SideAds } from '../components/SideAds';

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: Root,
});

function Root() {
  // The privacy policy is readable without signing up (ad reviewers and visitors land on it directly).
  const path = useRouterState({ select: (s) => s.location.pathname });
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
      {path !== '/privacy' && <Onboarding />}
      {import.meta.env.DEV && (
        <>
          <ReactQueryDevtools buttonPosition="bottom-left" />
          <TanStackRouterDevtools position="bottom-right" />
        </>
      )}
    </>
  );
}
