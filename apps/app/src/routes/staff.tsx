import { createFileRoute } from '@tanstack/react-router';
import { requireRole } from '../lib/home-route.ts';

export const Route = createFileRoute('/staff')({
  beforeLoad: ({ location }) => {
    requireRole('employee', location.href);
  },
});
