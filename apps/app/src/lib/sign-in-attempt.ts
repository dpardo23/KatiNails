let latest = 0;

/**
 * Empieza un envío: entrar, crear la cuenta o cambiar la contraseña. Lo que devuelve dice si sigue
 * siendo el último.
 */
export function startAttempt(): () => boolean {
  latest += 1;
  const attempt = latest;
  return () => attempt === latest;
}
