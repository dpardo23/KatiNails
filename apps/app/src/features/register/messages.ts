import type { RegistrationProblem } from '@katinails/contracts';
import {
  FIRST_NAMES_MAX_LENGTH,
  LAST_NAMES_MAX_LENGTH,
  PASSWORD_RULES,
  type PasswordRule,
} from '@katinails/domain';
import type { TFunction } from 'i18next';
import type { FieldName } from './form-values.ts';

/** Texto de cada problema de un campo. */
const PROBLEM_MESSAGES = {
  name_required: 'errors.firstNamesRequired',
  name_digits: 'errors.nameDigits',
  name_symbols: 'errors.nameSymbols',
  name_separators: 'errors.nameSeparators',
  name_too_long: 'errors.maxLength',
  email_required: 'errors.emailRequired',
  email_missing_at: 'errors.emailMissingAt',
  email_missing_domain: 'errors.emailMissingDomain',
  email_format: 'errors.emailFormat',
  email_taken: 'errors.emailTaken',
  age_required: 'errors.ageRequired',
  legal_required: 'errors.legalRequired',
  password_incomplete: 'register.passwordMissing',
  password_too_long: 'errors.passwordTooLong',
  password_too_heavy: 'errors.passwordTooHeavy',
  password_repeated: 'errors.passwordRepeated',
  password_sequence: 'errors.passwordSequence',
  password_personal: 'errors.passwordPersonal',
  password_breached: 'errors.passwordBreached',
  field_rejected: 'errors.fieldRejected',
} as const satisfies Record<RegistrationProblem, string> & Record<string, string>;

/** Lo que cambia cuando el problema es de los apellidos. */
const LAST_NAMES_MESSAGES = {
  name_required: 'errors.lastNamesRequired',
  name_digits: 'errors.lastNamesDigits',
  name_symbols: 'errors.lastNamesSymbols',
} as const;

const RULE_NAMES = {
  length: 'register.passwordRuleLength',
  lowercase: 'register.passwordRuleLowercase',
  uppercase: 'register.passwordRuleUppercase',
  digit: 'register.passwordRuleDigit',
  symbol: 'register.passwordRuleSymbol',
} as const satisfies Record<PasswordRule, string>;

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
  ageDeclaration: 'register.age',
  acceptLegal: 'register.legal',
} as const satisfies Record<FieldName, string>;

const isPasswordRule = (value: string): value is PasswordRule =>
  (PASSWORD_RULES as readonly string[]).includes(value);

/** Texto del problema en el idioma visible. Con enlaces, trae sus marcas. */
export function issueText(
  { problem, details }: FieldIssue,
  field: FieldName,
  t: TFunction,
  language: string,
): string {
  const isLastNames = field === 'lastNames';
  const own = isLastNames && Object.hasOwn(LAST_NAMES_MESSAGES, problem);
  const key = own
    ? LAST_NAMES_MESSAGES[problem as keyof typeof LAST_NAMES_MESSAGES]
    : PROBLEM_MESSAGES[problem];
  const list = new Intl.ListFormat(language, { type: 'conjunction' });
  return t(key, {
    characters: list.format(details),
    rules: list.format(details.filter(isPasswordRule).map((rule) => t(RULE_NAMES[rule]))),
    extra: details.join(''),
    max: isLastNames ? LAST_NAMES_MAX_LENGTH : FIRST_NAMES_MAX_LENGTH,
  });
}

/** Marcas de enlace que usan los textos traducidos. */
const LINK_TAGS = ['login', 'terms', 'privacy'] as const;

function withoutTags(text: string): string {
  return LINK_TAGS.reduce(
    (current, tag) => current.split(`<${tag}>`).join('').split(`</${tag}>`).join(''),
    text,
  );
}

/** Quita las marcas de los enlaces, para los lugares que ya son un enlace. */
export function plainText(text: string): string {
  let current = text;
  for (let next = withoutTags(current); next !== current; next = withoutTags(current)) {
    current = next;
  }
  return current;
}
