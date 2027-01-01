import type { Role } from '@katinails/domain';
import { type ParsedLocation, redirect, rootRouteId } from '@tanstack/react-router';
import { localePreference } from '../i18n/index.ts';
import { atMost } from './at-most.ts';
import { pendingOnboarding } from './onboarding.ts';
import { parseReturnTo } from './return-to.ts';
import { hasStoredSession, readStoredSession } from './session-key.ts';
import { roleOf, storedAccess } from './session-role.ts';
import { rememberDeparture, syncTabAccount, tabAccount } from './tab-account.ts';

const HOME = { client: '/', employee: '/staff/today', admin: '/admin/today' } as const;
/** Lo más que una ruta espera a que se renueve una sesión vencida (ms). */
const RENEWAL_LIMIT = 3000;
/** Lo más que "/login" espera los textos del idioma sin sesión (ms). */
const LOCALE_LIMIT = 1000;

/** Destino al entrar. Solo la clienta vuelve a la página que quería ver. */
export function homeRouteFor(role: Role, origin?: unknown): string {
  return (role === 'client' ? parseReturnTo(origin) : undefined) ?? HOME[role];
}

/**
 * Destino de quien tiene la sesión abierta. El personal sin segundo factor todavía no tiene panel:
 * mandarlo ahí daría vueltas sin fin.
 */
export function signedInRoute(origin?: unknown): string {
  const { role, hasSecondFactor } = storedAccess(readStoredSession());
  if (!role || (role !== 'client' && !hasSecondFactor)) return HOME.client;
  return homeRouteFor(role, origin);
}

/** Token de la sesión vencida, ya renovado, o `undefined` si no se pudo a tiempo. */
async function renewedToken(): Promise<string | undefined> {
  try {
    const { readAccessToken } = await import('./session.ts');
    return await atMost(RENEWAL_LIMIT, readAccessToken());
  } catch {
    return undefined;
  }
}

/** Una sesión vencida cuenta solo si se renueva: si no, nadie podría volver a entrar. */
async function hasOpenSession(): Promise<boolean> {
  const { role, isExpired } = storedAccess(readStoredSession());
  if (!role) return false;
  if (!isExpired) return true;
  return roleOf((await renewedToken()) ?? '') !== undefined;
}

/** Va en `beforeLoad` de "/login": con la sesión abierta no hay formulario que mostrar. */
export async function requireSignedOut(origin?: unknown): Promise<void> {
  if (!(await hasOpenSession())) {
    // Si la sesión acaba de terminar, aquí ya no queda nada de esa cuenta, tampoco su idioma.
    const previous = tabAccount();
    syncTabAccount();
    if (previous !== undefined && tabAccount() === undefined) {
      // Antes de mostrarse: si no, se vería un instante en el idioma de la cuenta.
      await atMost(LOCALE_LIMIT, localePreference.closeAccount(previous));
    }
    return;
  }
  // `href` y no `to`: el destino puede traer su búsqueda.
  redirect({ href: signedInRoute(origin), replace: true, throw: true });
}

/**
 * Va en `beforeLoad` de las rutas de un rol: a los demás los lleva a su panel y, sin sesión, a entrar.
 * Es el rol exacto, sin herencia: cada persona tiene un solo panel.
 */
export async function requireRole(required: Role, origin: string): Promise<void> {
  const stored = storedAccess(readStoredSession());
  // Si el servidor la rechaza, queda borrada. Sin red sigue guardada, y la página se ve.
  if (stored.role && stored.isExpired) await renewedToken();
  if (!hasStoredSession()) {
    // La pestaña tenía una cuenta y nadie cerró su sesión.
    if (tabAccount() !== undefined) rememberDeparture('expired');
    redirect({ to: '/login', search: { returnTo: origin }, replace: true, throw: true });
  }
  const { role, hasSecondFactor } = storedAccess(readStoredSession());
  if (role === required && (role === 'client' || hasSecondFactor)) return;
  redirect({ to: signedInRoute(), replace: true, throw: true });
}

/** La raíz sola es una dirección que la app no tiene, como "/terms": ahí se leen los documentos. */
const OPEN_WITHOUT_PROFILE: readonly string[] = ['/complete-profile', '/login', rootRouteId];

/**
 * Va en `beforeLoad` de la raíz: quien entró con Google por primera vez termina su primer paso antes
 * de ver otra pantalla. Lleva la página que quería.
 */
export function requireProfile(
  routeId: string | undefined,
  { href, search }: ParsedLocation,
): void {
  if (!pendingOnboarding() || OPEN_WITHOUT_PROFILE.includes(routeId ?? rootRouteId)) return;
  const { returnTo: origin } = search as { returnTo?: unknown };
  const returnTo = parseReturnTo(origin) ?? parseReturnTo(href);
  redirect({
    to: '/complete-profile',
    search: { returnTo: returnTo === HOME.client ? undefined : returnTo },
    replace: true,
    throw: true,
  });
}

/** Va en `beforeLoad` de "/complete-profile": quien ya tiene perfil sigue a donde iba. */
export async function requireOnboarding(origin: string | undefined): Promise<void> {
  await requireRole('client', origin ?? HOME.client);
  if (pendingOnboarding()) return;
  redirect({ href: signedInRoute(origin), replace: true, throw: true });
}
