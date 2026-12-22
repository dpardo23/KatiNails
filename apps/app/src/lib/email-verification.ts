import { queryOptions } from '@tanstack/react-query';
import { hasStoredSession } from './session-key.ts';

/** Correo sin verificar de la clienta con sesión. */
export const unverifiedEmailQuery = queryOptions({
  queryKey: ['unverified-email'],
  staleTime: 5 * 60_000,
  queryFn: async (): Promise<string | null> => {
    if (!hasStoredSession()) return null;
    const { readUnverifiedEmail } = await import('./session.ts');
    return readUnverifiedEmail();
  },
});
