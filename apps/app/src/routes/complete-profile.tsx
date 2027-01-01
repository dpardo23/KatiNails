import { createFileRoute } from '@tanstack/react-router';
import { OnboardingPage } from '../features/google-onboarding/OnboardingPage.tsx';
import { requireOnboarding } from '../lib/home-route.ts';
import { parseReturnTo } from '../lib/return-to.ts';

export const Route = createFileRoute('/complete-profile')({
  // Siempre con la clave: si faltara, el router conservaría el valor crudo de la dirección.
  validateSearch: (search: Record<string, unknown>): { returnTo?: string | undefined } => ({
    returnTo: parseReturnTo(search['returnTo']),
  }),
  beforeLoad: ({ search }) => requireOnboarding(search.returnTo),
  component: OnboardingPage,
});
