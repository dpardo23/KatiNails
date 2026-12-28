// cspell:ignore jwks
import {
  createRemoteJWKSet,
  customFetch,
  errors,
  type JWTPayload,
  jwtVerify,
  type JWTVerifyGetKey,
} from 'jose';
import { ApiError, ServiceError } from '../../errors.ts';
import type { SessionVerifier } from '../../ports/services.ts';

const AUTHENTICATED = 'authenticated';
const UUID = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/;

interface Options {
  supabaseUrl: string;
  issuer: string;
  fetch?: typeof fetch;
}

/** Datos de la sesión, o `undefined` si el token no es de una persona con sesión. */
function readClaims(payload: JWTPayload) {
  const { sub: userId = '' } = payload;
  if (payload['role'] !== AUTHENTICATED || !UUID.test(userId)) return undefined;
  return { userId, userRole: payload['user_role'], aal: payload['aal'] };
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
        return readClaims(payload);
      } catch (error) {
        // `jose` revisa el vencimiento al final: la firma, el emisor y la audiencia ya son válidos.
        if (error instanceof errors.JWTExpired && readClaims(error.payload)) {
          throw new ApiError('session_expired');
        }
        if (error instanceof errors.JOSEError) return undefined;
        throw error;
      }
    },
  };
}
