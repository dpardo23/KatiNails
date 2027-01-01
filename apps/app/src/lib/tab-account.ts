import { discardStaleOnboarding } from './onboarding.ts';
import { queryClient } from './query-client.ts';
import { readStoredSession, SESSION_KEY, sessionStore } from './session-key.ts';
import { storedAccess, storedAccount } from './session-role.ts';

let accountId: string | undefined;

/** Cuenta de esta pestaña. Sigue aquí cuando su sesión vence: dice de quién es lo escrito. */
export const tabAccount = (): string | undefined => accountId;

/** Toma la cuenta de la sesión guardada. Si cambió, borra lo consultado por la anterior. */
export function syncTabAccount(): void {
  const previous = accountId;
  accountId = storedAccount(readStoredSession());
  // También sin cambios: la sesión pudo terminar antes de recargar.
  discardStaleOnboarding();
  if (accountId === previous) return;
  queryClient.removeQueries({ type: 'inactive' });
  // Lo que está a la vista se consulta otra vez. Al entrar no: el aviso lo pone quien abre la sesión.
  if (accountId === undefined) void queryClient.resetQueries();
}

type Departure = 'logged_out' | 'expired';

const DEPARTURE_KEY = 'katinails.departure';

/** Cómo terminó la sesión de esta pestaña, sin nada de la cuenta. "/login" lo dice una vez y lo borra. */
export function lastDeparture(): Departure | undefined {
  try {
    return (sessionStorage.getItem(DEPARTURE_KEY) as Departure | null) ?? undefined;
  } catch {
    return undefined;
  }
}

/** Queda en la pestaña: la sesión puede vencer con ella abierta, y la persona recargar. */
export function rememberDeparture(next: Departure | undefined): void {
  try {
    if (next === undefined) sessionStorage.removeItem(DEPARTURE_KEY);
    else sessionStorage.setItem(DEPARTURE_KEY, next);
  } catch {
    // Con el almacenamiento bloqueado, "/login" sale sin aviso.
  }
}

/** Empieza de nuevo, como con la app recién abierta. Nada de la cuenta anterior se ve mientras tanto. */
export function restartTab(): void {
  document.documentElement.style.visibility = 'hidden';
  queryClient.clear();
  location.reload();
}

function check() {
  if (accountId !== undefined && accountId !== storedAccount(readStoredSession())) {
    restartTab();
    return;
  }
  syncTabAccount();
  document.documentElement.style.visibility = '';
}

const CLOSED_SESSIONS = 'katinails.closed-sessions';

/** Avisa a las copias de esta pestaña, que guardan la misma sesión. Va solo su id, nunca un token. */
export function announceClosedSession(sessionId: string | undefined): void {
  if (sessionId === undefined) return;
  const channel = new BroadcastChannel(CLOSED_SESSIONS);
  channel.postMessage(sessionId);
  channel.close();
}

/** Atiende lo que cambia la cuenta sin pasar por esta página: otra pestaña o la caché de páginas. */
export function watchTabAccount(): void {
  syncTabAccount();
  addEventListener('storage', ({ key }) => {
    // `null`: se borró todo lo guardado.
    if (key !== null && key !== SESSION_KEY) return;
    if (!sessionStore().isDetached()) check();
  });
  new BroadcastChannel(CLOSED_SESSIONS).addEventListener('message', ({ data }) => {
    if (data !== storedAccess(readStoredSession()).sessionId) return;
    sessionStore().removeItem(SESSION_KEY);
    restartTab();
  });
  // Al volver con "Atrás", el navegador puede pintar la página guardada antes de avisar.
  addEventListener('pagehide', () => {
    document.documentElement.style.visibility = 'hidden';
  });
  addEventListener('pageshow', ({ persisted }) => {
    if (persisted) check();
  });
}
