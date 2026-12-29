import type { RegistrationProblem } from '@katinails/contracts';
import { FIRST_NAMES_MAX_LENGTH, LAST_NAMES_MAX_LENGTH } from '@katinails/domain';
import type { TFunction } from 'i18next';
import { EMAIL_MESSAGES } from '../../lib/email-messages.ts';
import { isPasswordProblem, PASSWORD_MESSAGES, passwordText } from '../../lib/password-issue.ts';
import type { FieldName } from './form-values.ts';

/** Texto de cada problema de un campo. */
const PROBLEM_MESSAGES = {
  name_required: 'errors.firstNamesRequired',
  name_digits: 'errors.nameDigits',
  name_symbols: 'errors.nameSymbols',
  name_separators: 'errors.nameSeparators',
  name_too_long: 'errors.maxLength',
  ...EMAIL_MESSAGES,
  email_taken: 'errors.emailTaken',
  age_required: 'errors.ageRequired',
  legal_required: 'errors.legalRequired',
  ...PASSWORD_MESSAGES,
  field_rejected: 'errors.fieldRejected',
} as const satisfies Record<RegistrationProblem, string> & Record<string, string>;

/** Lo que cambia cuando el problema es de los apellidos. */
const LAST_NAMES_MESSAGES = {
  name_required: 'errors.lastNamesRequired',
  name_digits: 'errors.lastNamesDigits',
  name_symbols: 'errors.lastNamesSymbols',
} as const;

export type FieldProblem = keyof typeof PROBLEM_MESSAGES;

/** Un problema y sus partes: los caracteres que sobran, las reglas que faltan o cuánto sobra. */
export interface FieldIssue {
  problem: FieldProblem;
  details: readonly string[];
}

export function isFieldProblem(value: unknown): value is FieldProblem {
  return typeof value === 'string' && Object.hasOwn(PROBLEM_MESSAGES, value);
}

export const FIELD_LABELS = {
  firstNames: 'register.firstNames',
  lastNames: 'register.lastNames',
  email: 'register.email',
  password: 'register.password',
} as const satisfies Partial<Record<FieldName, string>>;

/** Texto del problema en el idioma visible. Con enlaces, trae sus marcas. */
export function issueText(
  { problem, details }: FieldIssue,
  field: FieldName,
  t: TFunction,
  language: string,
): string {
  if (isPasswordProblem(problem)) return passwordText({ problem, details }, t, language);
  const isLastNames = field === 'lastNames';
  const own = isLastNames && Object.hasOwn(LAST_NAMES_MESSAGES, problem);
  const key = own
    ? LAST_NAMES_MESSAGES[problem as keyof typeof LAST_NAMES_MESSAGES]
    : PROBLEM_MESSAGES[problem];
  return t(key, {
    characters: new Intl.ListFormat(language, { type: 'conjunction' }).format(details),
    max: isLastNames ? LAST_NAMES_MAX_LENGTH : FIRST_NAMES_MAX_LENGTH,
  });
}
