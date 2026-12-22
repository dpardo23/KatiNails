import { createFileRoute } from '@tanstack/react-router';
import { RegisterPage } from '../features/register/RegisterPage.tsx';
import { parseReturnTo } from '../lib/return-to.ts';

export const Route = createFileRoute('/register')({
  // Siempre con la clave: si faltara, el router conservaría el valor crudo de la dirección.
  validateSearch: (search: Record<string, unknown>): { returnTo?: string | undefined } => ({
    returnTo: parseReturnTo(search['returnTo']),
  }),
  component: RegisterPage,
});
