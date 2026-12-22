import type { RegistrationProblem } from '@katinails/contracts';
import type { FieldName } from './form-values.ts';

/** Texto de cada problema de un campo. */
const PROBLEM_MESSAGES = {
  first_names_required: 'errors.firstNamesRequired',
  name_letters: 'errors.nameLetters',
  last_name_required: 'errors.lastNameRequired',
  phone_required: 'errors.phoneRequired',
  phone_format: 'errors.phoneFormat',
  phone_taken: 'errors.phoneTaken',
  email_required: 'errors.emailRequired',
  email_format: 'errors.emailFormat',
  email_taken: 'errors.emailTaken',
  age_required: 'errors.ageRequired',
  legal_required: 'errors.legalRequired',
  password_too_short: 'errors.passwordTooShort',
  password_too_long: 'errors.passwordTooLong',
  password_personal: 'errors.passwordPersonal',
  password_breached: 'errors.passwordBreached',
  password_mismatch: 'errors.passwordMismatch',
  field_rejected: 'errors.fieldRejected',
} as const satisfies Record<RegistrationProblem, string> & Record<string, string>;

export type FieldProblem = keyof typeof PROBLEM_MESSAGES;

export function isFieldProblem(value: unknown): value is FieldProblem {
  return typeof value === 'string' && Object.hasOwn(PROBLEM_MESSAGES, value);
}

export const problemMessage = (problem: FieldProblem) => PROBLEM_MESSAGES[problem];

export const FIELD_LABELS = {
  firstNames: 'register.firstNames',
  paternalLastName: 'register.paternalLastName',
  maternalLastName: 'register.maternalLastName',
  phoneNumber: 'register.phone',
  email: 'register.email',
  password: 'register.password',
  passwordConfirm: 'register.passwordConfirm',
  ageDeclaration: 'register.age',
  acceptLegal: 'register.finish',
} as const satisfies Record<FieldName, string>;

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
