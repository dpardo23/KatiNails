import { createFileRoute } from '@tanstack/react-router';
import { RecoverPage } from '../features/recover/RecoverPage.tsx';
import { parseReturnTo } from '../lib/return-to.ts';

export const Route = createFileRoute('/recover')({
  // Siempre con la clave: si faltara, el router conservaría el valor crudo de la dirección.
  validateSearch: (search: Record<string, unknown>): { returnTo?: string | undefined } => ({
    returnTo: parseReturnTo(search['returnTo']),
  }),
  component: RecoverPage,
});
