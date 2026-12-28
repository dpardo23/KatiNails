import { localePreference } from '../i18n/index.ts';
import { discardDraft } from './draft.ts';
import { readStoredSession, SESSION_KEY, sessionStore } from './session-key.ts';
import { storedAccount } from './session-role.ts';
import { startAttempt } from './sign-in-attempt.ts';
import { rememberLogout, syncTabAccount } from './tab-account.ts';

async function revoke(session: string | null): Promise<void> {
  if (session === null) return;
  try {
    const { revokeSession } = await import('./session.ts');
    await revokeSession(JSON.parse(session) as Parameters<typeof revokeSession>[0]);
  } catch {
    // Sin conexión no se avisa al servidor. En el teléfono ya no queda nada.
  }
}

/**
 * Cierra la sesión de esta pestaña y borra lo que dejó en el teléfono, sin esperar a la red. No usa
 * `signOut` de supabase-js: antes de borrar puede esperar a que termine de renovar el token. El
 * service worker solo guarda la estructura de la app, que se queda.
 */
export function logOut(): void {
  const session = readStoredSession();
  startAttempt();
  sessionStore().removeItem(SESSION_KEY);
  discardDraft();
  syncTabAccount();
  rememberLogout();
  void localePreference.closeAccount(storedAccount(session));
  void revoke(session);
}
