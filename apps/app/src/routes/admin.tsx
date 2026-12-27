import { createFileRoute } from '@tanstack/react-router';
import { requireRole } from '../lib/home-route.ts';

export const Route = createFileRoute('/admin')({
  beforeLoad: () => {
    requireRole('admin');
  },
});
