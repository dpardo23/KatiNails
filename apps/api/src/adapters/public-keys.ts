// cspell:ignore jwks
import { createRemoteJWKSet, customFetch, errors, type JWTVerifyGetKey } from 'jose';
import { ServiceError } from '../errors.ts';

interface Options {
  url: string;
  service: 'auth' | 'google';
  fetch: typeof fetch;
}

/** Llaves públicas de quien firma los tokens, que `jose` guarda en caché. */
export function createPublicKeys({ url, service, fetch: request }: Options): JWTVerifyGetKey {
  const keys = createRemoteJWKSet(new URL(url), { [customFetch]: request });
  return async (header, token) => {
    try {
      return await keys(header, token);
    } catch (error) {
      // El token pide una llave que no existe o no dice cuál: es del token. Lo demás es nuestro.
      if (
        error instanceof errors.JWKSNoMatchingKey ||
        error instanceof errors.JWKSMultipleMatchingKeys
      ) {
        throw error;
      }
      throw new ServiceError(service, 'jwks_unavailable');
    }
  };
}
