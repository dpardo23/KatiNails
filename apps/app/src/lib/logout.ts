import { localePreference } from '../i18n/index.ts';
import { discardDraft } from './draft.ts';
import { readStoredSession, SESSION_KEY, sessionStore } from './session-key.ts';
import { storedAccess } from './session-role.ts';
import { startAttempt } from './sign-in-attempt.ts';
import {
  announceClosedSession,
  rememberDeparture,
  syncTabAccount,
  tabAccount,
} from './tab-account.ts';

async function revoke(session: string | null): Promise<void> {
  if (session === null) return;
  try {
    const { revokeSession } = await import('./session.ts');
    await revokeSession(JSON.parse(session) as Parameters<typeof revokeSession>[0]);
  } catch {
    // En el teléfono ya no queda nada, responda o no el servidor.
  }
}

/**
 * Cierra la sesión de esta pestaña y borra lo consultado y el idioma de su cuenta, sin esperar a la
 * red. Si ya se había borrado, olvida lo que quedaba de ella. No usa `signOut` de supabase-js: antes
 * de borrar puede esperar a que termine de renovar el token.
 */
export function closeSession(): void {
  const session = readStoredSession();
  const { accountId = tabAccount(), sessionId } = storedAccess(session);
  sessionStore().removeItem(SESSION_KEY);
  syncTabAccount();
  announceClosedSession(sessionId);
  void localePreference.closeAccount(accountId);
  void revoke(session);
}

/**
 * "Cerrar sesión": borra también lo escrito, y "/login" lo dice. El service worker solo guarda la
 * estructura de la app, que se queda.
 */
export function logOut(): void {
  startAttempt();
  closeSession();
  discardDraft();
  rememberDeparture('logged_out');
}
