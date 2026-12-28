import { parseRole, type Role } from '@katinails/domain';

interface SessionAccess {
  accountId: string | undefined;
  /** Sigue igual al renovar el token. */
  sessionId: string | undefined;
  role: Role | undefined;
  /** La sesión pasó el segundo factor. */
  hasSecondFactor: boolean;
  /** Venció, o no dice cuándo vence: hay que renovarla. */
  isExpired: boolean;
}

const NO_ACCESS: SessionAccess = {
  accountId: undefined,
  sessionId: undefined,
  role: undefined,
  hasSecondFactor: false,
  isExpired: true,
};

/** Permisos del token, sin verificar la firma: solo deciden qué se muestra. La barrera es el servidor. */
function accessOf(accessToken: string): SessionAccess {
  try {
    const payload = accessToken.split('.')[1] ?? '';
    const json = atob(payload.replaceAll('-', '+').replaceAll('_', '/'));
    const claims = JSON.parse(json) as {
      sub?: unknown;
      session_id?: unknown;
      user_role?: unknown;
      aal?: unknown;
      exp?: unknown;
    };
    return {
      accountId: typeof claims.sub === 'string' ? claims.sub : undefined,
      sessionId: typeof claims.session_id === 'string' ? claims.session_id : undefined,
      role: parseRole(claims.user_role),
      hasSecondFactor: claims.aal === 'aal2',
      isExpired: typeof claims.exp !== 'number' || claims.exp * 1000 <= Date.now(),
    };
  } catch {
    return NO_ACCESS;
  }
}

export const roleOf = (accessToken: string): Role | undefined => accessOf(accessToken).role;

/** Cuenta del token. Sin rol, o el personal sin segundo factor, la API no la atiende: no hay cuenta. */
export function accountOf(accessToken: string): string | undefined {
  const { accountId, role, hasSecondFactor } = accessOf(accessToken);
  return role === 'client' || (role && hasSecondFactor) ? accountId : undefined;
}

/** Solo cuenta el token de la sesión guardada: lo demás se puede escribir a mano. */
export function tokenOf(session: string | null): string {
  try {
    return (JSON.parse(session ?? '') as { access_token?: string }).access_token ?? '';
  } catch {
    return '';
  }
}

/** Permisos de la sesión guardada. */
export const storedAccess = (session: string | null) => accessOf(tokenOf(session));

export const storedAccount = (session: string | null) => accountOf(tokenOf(session));
