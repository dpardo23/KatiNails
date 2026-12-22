import type { QueryClient } from '@tanstack/react-query';
import { Outlet, createRootRouteWithContext } from '@tanstack/react-router';
import { AppHeader } from '../components/AppHeader.tsx';
import { OfflineBanner } from '../components/OfflineBanner.tsx';
import { VerifyEmailNotice } from '../components/VerifyEmailNotice.tsx';

interface RouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: () => (
    <>
      <OfflineBanner />
      <AppHeader />
      <VerifyEmailNotice />
      <Outlet />
    </>
  ),
});
