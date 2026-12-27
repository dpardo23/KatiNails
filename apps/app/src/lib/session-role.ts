import { parseRole, type Role } from '@katinails/domain';

interface SessionAccess {
  role: Role | undefined;
  /** La sesión pasó el segundo factor. */
  hasSecondFactor: boolean;
}

/** Permisos del token, sin verificar la firma: solo deciden qué se muestra. La barrera es el servidor. */
function accessOf(accessToken: string): SessionAccess {
  try {
    const payload = accessToken.split('.')[1] ?? '';
    const json = atob(payload.replaceAll('-', '+').replaceAll('_', '/'));
    const claims = JSON.parse(json) as { user_role?: unknown; aal?: unknown };
    return { role: parseRole(claims.user_role), hasSecondFactor: claims.aal === 'aal2' };
  } catch {
    return { role: undefined, hasSecondFactor: false };
  }
}

export const roleOf = (accessToken: string): Role | undefined => accessOf(accessToken).role;

/** Permisos de la sesión guardada. Solo cuenta el token: lo demás se puede escribir a mano. */
export function storedAccess(session: string | null): SessionAccess {
  try {
    return accessOf((JSON.parse(session ?? '') as { access_token: string }).access_token);
  } catch {
    return { role: undefined, hasSecondFactor: false };
  }
}
