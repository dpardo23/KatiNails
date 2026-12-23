/** Largo máximo de un correo (RFC 5321). */
export const EMAIL_MAX_LENGTH = 254;

/** Correo tal como se guarda: sin espacios alrededor y en minúsculas. */
export function canonicalEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Forma que se compara para buscar duplicados. Gmail ignora los puntos y lo que sigue al "+". */
export function normalizeEmailForDuplicates(email: string): string {
  const canonical = canonicalEmail(email);
  const gmailSuffix = '@gmail.com';
  if (!canonical.endsWith(gmailSuffix)) return canonical;

  const local = canonical.slice(0, -gmailSuffix.length);
  return `${local.replace(/\+.*$/, '').replaceAll('.', '')}${gmailSuffix}`;
}

export type EmailProblem = 'missing_at' | 'missing_domain';

/** Lo que le falta a un correo a medio escribir. `null` no garantiza que sea válido. */
export function findEmailProblem(email: string): EmailProblem | null {
  const canonical = canonicalEmail(email);
  if (!canonical.includes('@')) return 'missing_at';
  // Después de la arroba falta el punto o lo que le sigue: "ana@correo".
  return /@[^@]*[^@.]\.[^@.]{2,}$/.test(canonical) ? null : 'missing_domain';
}
