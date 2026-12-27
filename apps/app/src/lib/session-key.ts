export const SESSION_KEY = 'katinails.session';

/** La sesión guardada, sin cargar el cliente de Supabase. */
export function readStoredSession(): string | null {
  try {
    return sessionStorage.getItem(SESSION_KEY) ?? localStorage.getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export const hasStoredSession = (): boolean => readStoredSession() !== null;
