import { VERIFICATION_CODE_LENGTH } from '@katinails/domain';
import { z } from 'zod/mini';
import { parseWith } from './parse.ts';

const CODE = new RegExp(`^[0-9]{${String(VERIFICATION_CODE_LENGTH)}}$`);

export const codeSchema = z.string().check(z.regex(CODE));

/** Cuerpo de `POST /email-verifications`. */
export const emailVerificationSchema = z.strictObject({ code: codeSchema });
export type EmailVerification = z.infer<typeof emailVerificationSchema>;

export const emailVerificationResponseSchema = z.object({ emailVerified: z.literal(true) });
export type EmailVerificationResponse = z.infer<typeof emailVerificationResponseSchema>;

/** Cuerpo de `POST /email-verification-codes`, y también su respuesta: un objeto vacío. */
export const verificationCodeRequestSchema = z.strictObject({});
export type VerificationCodeRequest = z.infer<typeof verificationCodeRequestSchema>;

export const parseEmailVerification = (input: unknown) => parseWith(emailVerificationSchema, input);
export const parseVerificationCodeRequest = (input: unknown) =>
  parseWith(verificationCodeRequestSchema, input);
