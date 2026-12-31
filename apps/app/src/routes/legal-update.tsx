import { createFileRoute } from '@tanstack/react-router';
import { LegalUpdatePage } from '../features/legal-update/LegalUpdatePage.tsx';
import { requireRole } from '../lib/home-route.ts';
import { parseReturnTo } from '../lib/return-to.ts';

export const Route = createFileRoute('/legal-update')({
  // Siempre con la clave: si faltara, el router conservaría el valor crudo de la dirección.
  validateSearch: (search: Record<string, unknown>): { returnTo?: string | undefined } => ({
    returnTo: parseReturnTo(search['returnTo']),
  }),
  // Después de entrar se sigue donde se estaba, no aquí.
  beforeLoad: ({ search }) => requireRole('client', search.returnTo ?? '/'),
  component: LegalUpdatePage,
});
