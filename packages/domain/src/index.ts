// Reglas de negocio puras, sin acceso a red ni a base de datos. Importaciones relativas con extensión `.ts` (Deno).
export {
  canonicalEmail,
  EMAIL_MAX_LENGTH,
  type EmailProblem,
  findEmailProblem,
  normalizeEmailForDuplicates,
} from './email.ts';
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
export {
  AGE_DECLARATIONS,
  type AgeDeclaration,
  type Locale,
  LOCALES,
  type RegistrationEvent,
  registrationEvents,
} from './registration.ts';
export { hasRole, parseRole, type Role, ROLES } from './role.ts';
