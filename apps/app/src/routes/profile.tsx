import { createFileRoute } from '@tanstack/react-router';
import { ProfilePage } from '../features/profile/ProfilePage.tsx';
import { requireRole } from '../lib/home-route.ts';

export const Route = createFileRoute('/profile')({
  beforeLoad: ({ location }) => requireRole('client', location.href),
  component: ProfilePage,
});
