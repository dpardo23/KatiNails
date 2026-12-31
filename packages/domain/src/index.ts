// Reglas de negocio puras, sin acceso a red ni a base de datos. Importaciones relativas con extensión `.ts` (Deno).
export { DomainError } from './domain-error.ts';
export {
  canonicalEmail,
  EMAIL_MAX_LENGTH,
  type EmailProblem,
  findEmailProblem,
  normalizeEmailForDuplicates,
} from './email.ts';
export {
  assertEmailVerified,
  checkCodeAttempt,
  type CodeAttempt,
  EMAIL_VERIFICATION_REQUESTED,
  type EmailVerificationEvent,
  type EmailVerificationPayload,
  emailVerificationRequested,
  messageLocale,
  RESEND_WAIT_SECONDS,
  resendWaitSeconds,
  VERIFICATION_CODE_LENGTH,
  VERIFICATION_CODE_LIFETIME_MINUTES,
  VERIFICATION_CODES_PER_DAY,
  VERIFICATION_CODES_PER_HOUR,
} from './email-verification.ts';
export {
  assertLegalAccepted,
  LEGAL_DOCUMENTS,
  LegalAcceptanceRequiredError,
  type LegalDocument,
  type LegalVersion,
} from './legal.ts';
export { chooseLocale, detectLocale, formatTime } from './locale.ts';
export {
  checkPassword,
  missingPasswordRules,
  PASSWORD_MAX_LENGTH,
  PASSWORD_RULES,
  passwordExcess,
  type PasswordProblem,
  type PasswordRule,
} from './password.ts';
export {
  PASSWORD_RESET_REQUESTED,
  type PasswordResetEvent,
  passwordResetRequested,
} from './password-reset.ts';
export {
  findNameProblem,
  FIRST_NAMES_MAX_LENGTH,
  forbiddenNameCharacters,
  LAST_NAMES_MAX_LENGTH,
  type NameProblem,
  normalizeName,
} from './person-name.ts';
export {
  isValidPhone,
  nationalNumber,
  PHONE_COUNTRIES,
  type PhoneCountryCode,
  toE164,
} from './phone.ts';
export { AGE_DECLARATIONS, type AgeDeclaration, type Locale, LOCALES } from './registration.ts';
export { hasRole, parseRole, type Role } from './role.ts';
export {
  failuresAfter,
  SIGN_IN_FAILURES_RESET_HOURS,
  type SignInFailures,
  signInWaitSeconds,
} from './sign-in.ts';
