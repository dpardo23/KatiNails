// cspell:ignore jwks
import { createRemoteJWKSet, customFetch, errors, jwtVerify, type JWTVerifyGetKey } from 'jose';
import { ServiceError } from '../../errors.ts';
import type { SessionVerifier } from '../../ports/services.ts';

const AUTHENTICATED = 'authenticated';
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

interface Options {
  supabaseUrl: string;
  issuer: string;
  fetch?: typeof fetch;
}

/** Verifica las sesiones con las llaves públicas de Supabase Auth, que `jose` guarda en caché. */
export function createSessionVerifier({
  supabaseUrl,
  issuer,
  fetch: request = fetch,
}: Options): SessionVerifier {
  const keys = createRemoteJWKSet(new URL(`${supabaseUrl}/auth/v1/.well-known/jwks.json`), {
    [customFetch]: request,
  });
  const findKey: JWTVerifyGetKey = async (header, token) => {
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
      throw new ServiceError('auth', 'jwks_unavailable');
    }
  };

  return {
    async verify(token) {
      try {
        const { payload } = await jwtVerify(token, findKey, {
          algorithms: ['ES256'],
          issuer,
          audience: AUTHENTICATED,
          requiredClaims: ['sub', 'exp'],
        });
        if (payload['role'] !== AUTHENTICATED) return undefined;
        const { sub: userId = '' } = payload;
        if (!UUID.test(userId)) return undefined;
        return { userId, userRole: payload['user_role'], aal: payload['aal'] };
      } catch (error) {
        if (error instanceof errors.JOSEError) return undefined;
        throw error;
      }
    },
  };
}
