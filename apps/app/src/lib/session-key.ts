export const SESSION_KEY = 'katinails.session';

/** Dice si hay una sesión guardada, sin cargar el cliente de Supabase. */
export function hasStoredSession(): boolean {
  try {
    return (sessionStorage.getItem(SESSION_KEY) ?? localStorage.getItem(SESSION_KEY)) !== null;
  } catch {
    return false;
  }
}
