import { discardDraftOfOthers } from './draft.ts';
import { rememberLoginEmail } from './login-email.ts';
import { hasStoredSession, readStoredSession, SESSION_KEY, sessionStore } from './session-key.ts';
import { storedAccount } from './session-role.ts';
import { rememberDeparture, restartTab, tabAccount } from './tab-account.ts';

interface Request {
  /** De quién es lo que está en la pantalla. */
  accountId: string | undefined;
  email: string | undefined;
  promise: Promise<boolean>;
  answer: (isBack: boolean) => void;
}

let request: Request | undefined;
const listeners = new Set<() => void>();

function change(next: Request | undefined) {
  request = next;
  for (const listener of listeners) listener();
}

export const isAskingToSignIn = (): boolean => request !== undefined;

export function subscribeToExpiry(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

const isStoredFor = (accountId: string | undefined) =>
  accountId !== undefined && storedAccount(readStoredSession()) === accountId;

/**
 * Pide entrar de nuevo sobre la misma pantalla. Da `true` si entró la misma cuenta: lo escrito sigue
 * ahí y se puede enviar. Con `false` cerró el diálogo y ya va a "/login". Con otra cuenta no
 * responde: la página empieza de nuevo.
 */
export function signInAgain(email?: string): Promise<boolean> {
  if (request) return request.promise;
  const accountId = tabAccount();
  if (isStoredFor(accountId)) return Promise.resolve(true);
  let answer: Request['answer'] = () => undefined;
  const promise = new Promise<boolean>((resolve) => (answer = resolve));
  if (hasStoredSession()) {
    discardDraftOfOthers(storedAccount(readStoredSession()));
    restartTab();
    return promise;
  }
  if (email !== undefined) rememberLoginEmail(email);
  change({ accountId, email, promise, answer });
  return promise;
}

/**
 * Con el diálogo abierto, alguien entró en otra pestaña con "Mantener sesión". Si es la misma cuenta,
 * esta toma su sesión y llama a `onBack`. Si es otra, empieza de nuevo sin nada de la anterior, y
 * sigue sin sesión.
 */
export function watchSignInElsewhere(onBack: () => void): () => void {
  const onStorage = ({ key, newValue }: StorageEvent) => {
    if (key !== SESSION_KEY || newValue === null) return;
    const accountId = storedAccount(newValue);
    if (accountId !== undefined && accountId === request?.accountId) {
      sessionStore().reattach();
      rememberDeparture(undefined);
      onBack();
      return;
    }
    discardDraftOfOthers(accountId);
    restartTab();
  };
  addEventListener('storage', onStorage);
  return () => {
    removeEventListener('storage', onStorage);
  };
}

/** Entró desde el diálogo. */
export function resumeAfterSignIn(): void {
  if (!request) return;
  if (!isStoredFor(request.accountId)) {
    restartTab();
    return;
  }
  request.answer(true);
  change(undefined);
}

/** El diálogo se cerró sin una sesión abierta. */
export function giveUpSignIn(): void {
  if (!request) return;
  if (request.email !== undefined) rememberLoginEmail(request.email);
  request.answer(false);
  change(undefined);
}
