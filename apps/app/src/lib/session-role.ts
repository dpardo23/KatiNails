import { parseRole, type Role } from '@katinails/domain';

/** Rol del token, sin verificar la firma: solo decide qué se muestra. La barrera es el servidor. */
export function roleOf(accessToken: string): Role | undefined {
  try {
    const payload = accessToken.split('.')[1] ?? '';
    const json = atob(payload.replaceAll('-', '+').replaceAll('_', '/'));
    return parseRole((JSON.parse(json) as { user_role?: unknown }).user_role);
  } catch {
    return undefined;
  }
}
