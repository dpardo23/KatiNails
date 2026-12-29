import { SessionStorage } from './session-storage.ts';

export const SESSION_KEY = 'katinails.session';

/** Como función: con el almacenamiento bloqueado, el navegador falla con solo nombrarlo. */
export const sessionStore = () => new SessionStorage(localStorage, sessionStorage);

/** La sesión guardada, sin cargar el cliente de Supabase. */
export function readStoredSession(): string | null {
  try {
    return sessionStore().getItem(SESSION_KEY);
  } catch {
    return null;
  }
}

export const hasStoredSession = (): boolean => readStoredSession() !== null;
