import { createFileRoute, redirect } from '@tanstack/react-router';

export const Route = createFileRoute('/staff/')({
  beforeLoad: () => {
    redirect({ to: '/staff/today', replace: true, throw: true });
  },
});
