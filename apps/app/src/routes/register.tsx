import { createFileRoute } from '@tanstack/react-router';
import { RegisterPage } from '../features/register/RegisterPage.tsx';
import { parseStep, type Step } from '../features/register/steps.ts';
import { parseReturnTo } from '../lib/return-to.ts';

export const Route = createFileRoute('/register')({
  // Siempre con la clave: si faltara, el router conservaría el valor crudo de la dirección.
  validateSearch: (
    search: Record<string, unknown>,
  ): { returnTo?: string | undefined; step?: Step | undefined } => ({
    returnTo: parseReturnTo(search['returnTo']),
    step: parseStep(search['step']),
  }),
  component: RegisterPage,
});
