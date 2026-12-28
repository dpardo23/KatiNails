let latest = 0;

/** Empieza un envío, de inicio de sesión o de registro. Lo que devuelve dice si sigue siendo el último. */
export function startAttempt(): () => boolean {
  latest += 1;
  const attempt = latest;
  return () => attempt === latest;
}
