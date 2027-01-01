import { readStoredSession, SESSION_KEY } from './session-key.ts';
import { storedAccount } from './session-role.ts';

const KEY = 'katinails.onboarding';

/** Lo que se sabe de quien entró con Google y todavía no tiene perfil. */
interface Onboarding {
  firstNames: string;
  lastNames: string;
  /** Había una cuenta sin verificar con su correo y se reinició. */
  isRestarted: boolean;
}

interface PendingOnboarding extends Onboarding {
  accountId: string;
}

const currentAccount = () => storedAccount(readStoredSession());

function read(place: Storage): PendingOnboarding | undefined {
  try {
    return (JSON.parse(place.getItem(KEY) ?? 'null') as PendingOnboarding | null) ?? undefined;
  } catch {
    return undefined;
  }
}

/** El primer paso que le falta a la cuenta abierta, o `undefined` si no falta. */
export function pendingOnboarding(): PendingOnboarding | undefined {
  const accountId = currentAccount();
  if (accountId === undefined) return undefined;
  try {
    return [sessionStorage, localStorage]
      .map(read)
      .find((pending) => pending?.accountId === accountId);
  } catch {
    return undefined;
  }
}

/** Ya no le falta a esa cuenta. Tampoco queda su nombre en el teléfono. */
export function finishOnboarding(accountId = currentAccount()): void {
  try {
    for (const place of [sessionStorage, localStorage]) {
      if (read(place)?.accountId === accountId) place.removeItem(KEY);
    }
  } catch {
    // Con el almacenamiento bloqueado no hay nada guardado.
  }
}

/** Borra lo de una cuenta cuya sesión no está guardada en ese mismo lugar. Lo de otra pestaña sigue. */
export function discardStaleOnboarding(): void {
  try {
    for (const place of [sessionStorage, localStorage]) {
      if (read(place)?.accountId !== storedAccount(place.getItem(SESSION_KEY))) {
        place.removeItem(KEY);
      }
    }
  } catch {
    // Con el almacenamiento bloqueado no hay nada guardado.
  }
}

/** A la cuenta abierta le falta el primer paso. Dura lo mismo que su sesión. */
export function startOnboarding(onboarding: Onboarding): void {
  const accountId = currentAccount();
  if (accountId === undefined) return;
  finishOnboarding(accountId);
  const place = sessionStorage.getItem(SESSION_KEY) === null ? localStorage : sessionStorage;
  place.setItem(KEY, JSON.stringify({ accountId, ...onboarding }));
}

/** Pone lo guardado al día con la base. Devuelve `true` si cambió. */
export function syncOnboarding(isMissing: boolean): boolean {
  if (isMissing === (pendingOnboarding() !== undefined)) return false;
  if (isMissing) startOnboarding({ firstNames: '', lastNames: '', isRestarted: false });
  else finishOnboarding();
  return true;
}

const textOf = (value: unknown) => (typeof value === 'string' ? value : '');

/** Nombres y apellidos del token de Google. No se verifica: solo llenan campos que se corrigen. */
export function namesFromGoogle(idToken: string): Pick<Onboarding, 'firstNames' | 'lastNames'> {
  try {
    const payload = (idToken.split('.')[1] ?? '').replaceAll('-', '+').replaceAll('_', '/');
    const bytes = Uint8Array.from(atob(payload), (character) => character.charCodeAt(0));
    const claims = JSON.parse(new TextDecoder().decode(bytes)) as Record<string, unknown>;
    return {
      firstNames: textOf(claims['given_name']),
      lastNames: textOf(claims['family_name']),
    };
  } catch {
    return { firstNames: '', lastNames: '' };
  }
}
