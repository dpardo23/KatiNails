/** Dominio que no existe: solo sirve para resolver una ruta relativa. */
const BASE = 'https://app.invalid';
/** Volver a una de estas dejaría a la persona dando vueltas. */
const ACCESS_PATHS = [
  '/login',
  '/register',
  '/recover',
  '/verify-email',
  '/legal-update',
  '/complete-profile',
];

/**
 * Página de origen a la que se vuelve después de entrar. Solo acepta una ruta de la app; con
 * cualquier otra cosa devuelve `undefined`, para que nadie use el enlace para llevar a otro sitio.
 */
export function parseReturnTo(value: unknown): string | undefined {
  // El navegador lee "\" como "/" y borra los saltos de línea y las tabulaciones.
  if (typeof value !== 'string' || !value.startsWith('/') || /[\\\p{Cc}]/u.test(value)) {
    return undefined;
  }
  if (!URL.canParse(value, BASE)) return undefined;
  const { origin, pathname, search, hash } = new URL(value, BASE);
  // "/..//sitio.com" queda en "//sitio.com" al resolverse.
  if (origin !== BASE || pathname.startsWith('//')) return undefined;
  try {
    // El router abre "/login" también con mayúsculas o con letras escritas como "%6C".
    const path = decodeURIComponent(pathname).replace(/\/+$/, '').toLowerCase();
    if (ACCESS_PATHS.includes(path)) return undefined;
  } catch {
    return undefined;
  }
  return `${pathname}${search}${hash}`;
}

/** Dirección de una pantalla de acceso que lleva la página de origen, si hay. */
export const withReturnTo = (path: string, returnTo: string | undefined) =>
  returnTo ? `${path}?${new URLSearchParams({ returnTo }).toString()}` : path;
