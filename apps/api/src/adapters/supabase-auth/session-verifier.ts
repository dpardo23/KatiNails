// cspell:ignore jwks
import { errors, type JWTPayload, jwtVerify } from 'jose';
import { ApiError } from '../../errors.ts';
import type { SessionVerifier } from '../../ports/services.ts';
import { createPublicKeys } from '../public-keys.ts';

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

/** Verifica las sesiones con las llaves públicas de Supabase Auth. */
export function createSessionVerifier({
  supabaseUrl,
  issuer,
  fetch: request = fetch,
}: Options): SessionVerifier {
  const findKey = createPublicKeys({
    url: `${supabaseUrl}/auth/v1/.well-known/jwks.json`,
    service: 'auth',
    fetch: request,
  });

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
