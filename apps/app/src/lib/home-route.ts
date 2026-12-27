import type { Role } from '@katinails/domain';
import { redirect } from '@tanstack/react-router';
import { parseReturnTo } from './return-to.ts';
import { readStoredSession } from './session-key.ts';
import { storedAccess } from './session-role.ts';

const HOME = { client: '/', employee: '/staff/today', admin: '/admin/today' } as const;

/** Destino al entrar. Solo la clienta vuelve a la página que quería ver. */
export function homeRouteFor(role: Role, origin?: unknown): string {
  return (role === 'client' ? parseReturnTo(origin) : undefined) ?? HOME[role];
}

/**
 * Va en `beforeLoad` de las rutas de un rol: a los demás los lleva a su panel. Es el rol exacto, sin
 * herencia: cada persona tiene un solo panel.
 */
export function requireRole(required: Role): void {
  const { role, hasSecondFactor } = storedAccess(readStoredSession());
  if (role === required && (role === 'client' || hasSecondFactor)) return;
  // Sin segundo factor el personal no tiene panel: mandarlo ahí daría vueltas sin fin.
  const to = role && hasSecondFactor ? HOME[role] : HOME.client;
  redirect({ to, replace: true, throw: true });
}
