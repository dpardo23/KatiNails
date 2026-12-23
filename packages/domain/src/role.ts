export const ROLES = ['client', 'employee', 'admin'] as const;
export type Role = (typeof ROLES)[number];

/** Rol del claim `user_role`. El rol técnico `backup` no es de una persona. */
export function parseRole(value: unknown): Role | undefined {
  return ROLES.find((role) => role === value);
}

/** Misma herencia que `private.has_role` en la base: `admin` incluye `employee`. */
export function hasRole(role: Role, required: Role): boolean {
  return role === required || (role === 'admin' && required === 'employee');
}
