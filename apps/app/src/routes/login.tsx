import { createFileRoute } from '@tanstack/react-router';
import { LoginPage } from '../features/login/LoginPage.tsx';
import { requireSignedOut } from '../lib/home-route.ts';
import { parseReturnTo } from '../lib/return-to.ts';

export const Route = createFileRoute('/login')({
  // Siempre con la clave: si faltara, el router conservaría el valor crudo de la dirección.
  validateSearch: (search: Record<string, unknown>): { returnTo?: string | undefined } => ({
    returnTo: parseReturnTo(search['returnTo']),
  }),
  beforeLoad: ({ search }) => requireSignedOut(search.returnTo),
  component: LoginPage,
});
