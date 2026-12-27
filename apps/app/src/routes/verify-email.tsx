import { createFileRoute } from '@tanstack/react-router';
import { VerifyEmailPage } from '../features/verify-email/VerifyEmailPage.tsx';
import { parseReturnTo } from '../lib/return-to.ts';

export const Route = createFileRoute('/verify-email')({
  // Siempre con la clave: si faltara, el router conservaría el valor crudo de la dirección.
  validateSearch: (search: Record<string, unknown>): { returnTo?: string | undefined } => ({
    returnTo: parseReturnTo(search['returnTo']),
  }),
  component: VerifyEmailPage,
});
