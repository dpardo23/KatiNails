import { z } from 'zod/mini';
import { parseWith } from './parse.ts';
import { registrationResponseSchema } from './registration.ts';

const ID_TOKEN_MAX_LENGTH = 8192;
const NONCE_MAX_LENGTH = 256;

/** Cuerpo de `POST /sessions/google`. */
export const googleSignInSchema = z.strictObject({
  idToken: z.string().check(z.minLength(1), z.maxLength(ID_TOKEN_MAX_LENGTH)),
  /** En claro: el token de Google lleva su resumen SHA-256. */
  nonce: z.string().check(z.minLength(1), z.maxLength(NONCE_MAX_LENGTH)),
  keepSession: z.boolean(),
});
export type GoogleSignIn = z.output<typeof googleSignInSchema>;

export const parseGoogleSignIn = (input: unknown) => parseWith(googleSignInSchema, input);

export const googleSignInResponseSchema = z.extend(registrationResponseSchema, {
  emailVerified: z.literal(true),
  /** Le falta el paso de primera vez. */
  needsOnboarding: z.boolean(),
  /** La cuenta tenía el correo sin verificar: su contraseña anterior ya no sirve. */
  accountClaimed: z.boolean(),
});
export type GoogleSignInResponse = z.infer<typeof googleSignInResponseSchema>;
