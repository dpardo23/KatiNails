import { hasRole, parseRole } from '@katinails/domain';
import type { Context, MiddlewareHandler } from 'hono';
import { ApiError } from '../errors.ts';
import type { SessionVerifier } from '../ports/services.ts';
import type { ApiEnv } from './env.ts';

/** Lo único que se usa sin sesión. Toda otra ruta, exista o no, la exige. */
const PUBLIC_ROUTES = [
  'GET /api/health',
  'HEAD /api/health',
  'POST /api/registrations',
  'POST /api/sessions',
  'POST /api/sessions/google',
  'POST /api/password-resets',
  'POST /api/password-resets/confirm',
];
const BEARER = /^Bearer +(\S+)$/i;

/** Exige una sesión de una persona con rol y, al personal, su segundo factor. */
export function requireSession(sessions: SessionVerifier): MiddlewareHandler<ApiEnv> {
  return async (c, next) => {
    if (PUBLIC_ROUTES.includes(`${c.req.method} ${c.req.path}`)) {
      await next();
      return;
    }
    const token = BEARER.exec(c.req.header('authorization') ?? '')?.[1];
    if (token === undefined) throw new ApiError('unauthorized');
    const session = await c.get('trace').external(() => sessions.verify(token));
    if (!session) throw new ApiError('unauthorized');

    const role = parseRole(session.userRole);
    if (!role) throw new ApiError('forbidden');
    if (hasRole(role, 'employee') && session.aal !== 'aal2') throw new ApiError('mfa_required');
    c.set('session', { userId: session.userId, role });
    await next();
  };
}

/** Id de la clienta de la sesión. El personal no usa estos comandos. */
export function requireClient(c: Context<ApiEnv>): string {
  const session = c.get('session');
  if (session?.role !== 'client') throw new ApiError('forbidden');
  return session.userId;
}
