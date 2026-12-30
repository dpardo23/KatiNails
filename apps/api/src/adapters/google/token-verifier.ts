import { errors, type JWTPayload, jwtVerify } from 'jose';
import { sha256Hex } from '../../crypto.ts';
import type { GoogleTokenVerifier } from '../../ports/services.ts';
import { createPublicKeys } from '../public-keys.ts';

const ISSUERS = ['https://accounts.google.com', 'accounts.google.com'];

interface Options {
  clientId: string;
  certsUrl: string;
  fetch?: typeof fetch;
}

/** Los datos de la persona, o `undefined` si el token no trae los que hacen falta. */
function readIdentity({ sub, email, email_verified: emailVerified }: JWTPayload) {
  if (typeof sub !== 'string' || sub === '') return undefined;
  if (typeof email !== 'string' || email.trim() === '') return undefined;
  return { sub, email, emailVerified: emailVerified === true };
}

/** Verifica los tokens de Google con sus llaves públicas. */
export function createGoogleTokenVerifier({
  clientId,
  certsUrl,
  fetch: request = fetch,
}: Options): GoogleTokenVerifier {
  const findKey = createPublicKeys({ url: certsUrl, service: 'google', fetch: request });

  return {
    async verify(idToken, nonce) {
      try {
        const { payload } = await jwtVerify(idToken, findKey, {
          algorithms: ['RS256'],
          issuer: ISSUERS,
          audience: clientId,
          requiredClaims: ['exp'],
        });
        if (payload['nonce'] !== (await sha256Hex(nonce))) return undefined;
        return readIdentity(payload);
      } catch (error) {
        if (error instanceof errors.JOSEError) return undefined;
        throw error;
      }
    },
  };
}
