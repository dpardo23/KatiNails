// Reglas de negocio puras, sin acceso a red ni a base de datos. Importaciones relativas con extensión `.ts` (Deno).
export { canonicalEmail, EMAIL_MAX_LENGTH, normalizeEmailForDuplicates } from './email.ts';
export {
  checkPassword,
  PASSWORD_MAX_BYTES,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  type PasswordProblem,
  passwordStrength,
  type PasswordStrength,
} from './password.ts';
export { hasLastName, isValidName, normalizeName } from './person-name.ts';
export {
  isValidPhone,
  nationalNumber,
  PHONE_COUNTRIES,
  type PhoneCountryCode,
  toE164,
} from './phone.ts';
export {
  AGE_DECLARATIONS,
  type AgeDeclaration,
  CONSENT_TYPES,
  type ConsentType,
  type Locale,
  LOCALES,
  type RegistrationEvent,
  registrationEvents,
} from './registration.ts';
