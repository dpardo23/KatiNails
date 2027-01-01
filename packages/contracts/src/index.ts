// Esquemas Zod compartidos entre la app y la API. Importaciones relativas con extensión `.ts` (Deno).
export { type AccountLocale, accountLocaleSchema, parseAccountLocale } from './account-locale.ts';
export { API_ERROR_CODES, type ApiError, type ApiErrorCode, apiErrorSchema } from './errors.ts';
export {
  type EmailVerification,
  type EmailVerificationResponse,
  emailVerificationResponseSchema,
  emailVerificationSchema,
  parseEmailVerification,
  parseVerificationCodeRequest,
  type VerificationCodeRequest,
  verificationCodeRequestSchema,
} from './email-verification.ts';
export {
  type GoogleRegistration,
  type GoogleRegistrationInput,
  type GoogleRegistrationProblem,
  type GoogleRegistrationResponse,
  googleRegistrationResponseSchema,
  googleRegistrationSchema,
  parseGoogleRegistration,
} from './google-registration.ts';
export {
  type GoogleSignIn,
  type GoogleSignInResponse,
  googleSignInResponseSchema,
  googleSignInSchema,
  parseGoogleSignIn,
} from './google-sign-in.ts';
export { idempotencyKeySchema } from './idempotency.ts';
export {
  type LegalAcceptances,
  legalAcceptancesSchema,
  parseLegalAcceptances,
} from './legal-acceptances.ts';
export type { Parsed } from './parse.ts';
export {
  parsePasswordReset,
  parsePasswordResetRequest,
  type PasswordReset,
  type PasswordResetRequest,
  passwordResetRequestSchema,
  type PasswordResetResponse,
  passwordResetResponseSchema,
  passwordResetSchema,
} from './password-reset.ts';
export {
  parseRegistration,
  type Registration,
  type RegistrationInput,
  type RegistrationProblem,
  type RegistrationResponse,
  registrationResponseSchema,
  registrationSchema,
  type Session,
  sessionSchema,
} from './registration.ts';
export {
  parseSignIn,
  type SignIn,
  type SignInResponse,
  signInResponseSchema,
  signInSchema,
} from './sign-in.ts';
