import { createRootRouteWithContext, Outlet } from '@tanstack/react-router';
import type { QueryClient } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { TanStackRouterDevtools } from '@tanstack/react-router-devtools';
import { TopBar } from '../components/TopBar';
import { Masthead } from '../components/Masthead';
import { Onboarding } from '../components/Onboarding';

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  component: Root,
});

function Root() {
  return (
    <>
      <main className="mx-auto max-w-[1000px] px-[max(12px,env(safe-area-inset-right))] pt-[max(12px,env(safe-area-inset-top))] pb-[calc(28px+env(safe-area-inset-bottom))] md:px-8 md:pt-5 md:pb-10">
        <TopBar />
        <Masthead />
        <Outlet />
      </main>
      <Onboarding />
      {import.meta.env.DEV && (
        <>
          <ReactQueryDevtools buttonPosition="bottom-left" />
          <TanStackRouterDevtools position="bottom-right" />
        </>
      )}
    </>
  );
}
