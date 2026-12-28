/**
 * Correo que una pantalla de cuenta le pasa a otra: del registro a "/login" y de ahí a
 * "/recover". Vive solo en memoria: el historial del navegador y el almacenamiento se guardan en
 * disco, y el correo no debe quedar ahí.
 */
let pendingEmail: string | undefined;

export function rememberLoginEmail(email: string): void {
  pendingEmail = email.trim() || undefined;
}

/** Devuelve el correo una sola vez y lo olvida. */
export function takeLoginEmail(): string | undefined {
  const email = pendingEmail;
  pendingEmail = undefined;
  return email;
}
