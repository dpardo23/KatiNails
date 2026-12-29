import type { QueryClient } from '@tanstack/react-query';
import { Outlet, createRootRouteWithContext } from '@tanstack/react-router';
import { AccountNotice } from '../components/AccountNotice.tsx';
import { AppHeader } from '../components/AppHeader.tsx';
import { LocaleNotice } from '../components/LocaleNotice.tsx';
import { OfflineBanner } from '../components/OfflineBanner.tsx';
import { SessionExpired } from '../components/SessionExpired.tsx';
import { VerifyEmailNotice } from '../components/VerifyEmailNotice.tsx';

interface RouterContext {
  queryClient: QueryClient;
}

export const Route = createRootRouteWithContext<RouterContext>()({
  component: () => (
    <>
      <OfflineBanner />
      <AppHeader />
      <AccountNotice />
      <LocaleNotice />
      <Outlet />
      <VerifyEmailNotice />
      <SessionExpired />
    </>
  ),
});
