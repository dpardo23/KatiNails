import type { RegistrationProblem } from '@katinails/contracts';
import {
  missingPasswordRules,
  PASSWORD_MAX_LENGTH,
  PASSWORD_RULES,
  passwordExcess,
  type PasswordRule,
} from '@katinails/domain';
import type { TFunction } from 'i18next';

/** Texto de cada problema de una contraseña nueva. */
export const PASSWORD_MESSAGES = {
  password_incomplete: 'register.passwordMissing',
  password_too_long: 'errors.passwordTooLong',
  password_too_heavy: 'errors.passwordTooHeavy',
  password_repeated: 'errors.passwordRepeated',
  password_sequence: 'errors.passwordSequence',
  password_personal: 'errors.passwordPersonal',
  password_breached: 'errors.passwordBreached',
} as const satisfies Record<Extract<RegistrationProblem, `password_${string}`>, string> &
  Record<string, string>;

const RULE_NAMES = {
  length: 'register.passwordRuleLength',
  lowercase: 'register.passwordRuleLowercase',
  uppercase: 'register.passwordRuleUppercase',
  digit: 'register.passwordRuleDigit',
  symbol: 'register.passwordRuleSymbol',
} as const satisfies Record<PasswordRule, string>;

type PasswordFieldProblem = keyof typeof PASSWORD_MESSAGES;

/** Un problema y sus partes: las reglas que faltan o cuánto sobra. */
export interface PasswordIssue {
  problem: PasswordFieldProblem;
  details: readonly string[];
}

export const isPasswordProblem = (value: string): value is PasswordFieldProblem =>
  Object.hasOwn(PASSWORD_MESSAGES, value);

const isPasswordRule = (value: string): value is PasswordRule =>
  (PASSWORD_RULES as readonly string[]).includes(value);

/** Suma las partes al problema, y lo precisa para que el texto diga la verdad. */
export function passwordIssue(problem: PasswordFieldProblem, password: string): PasswordIssue {
  switch (problem) {
    case 'password_incomplete':
      return { problem, details: missingPasswordRules(password) };
    case 'password_too_long':
    case 'password_too_heavy': {
      // Cabe en caracteres, pero no en bytes: las tildes y los emojis ocupan más.
      const isTooHeavy = Array.from(password).length <= PASSWORD_MAX_LENGTH;
      return {
        problem: isTooHeavy ? 'password_too_heavy' : 'password_too_long',
        details: [String(passwordExcess(password))],
      };
    }
    default:
      return { problem, details: [] };
  }
}

/** Texto del problema en el idioma visible. */
export function passwordText(
  { problem, details }: PasswordIssue,
  t: TFunction,
  language: string,
): string {
  const rules = details.filter(isPasswordRule).map((rule) => t(RULE_NAMES[rule]));
  return t(PASSWORD_MESSAGES[problem], {
    rules: new Intl.ListFormat(language, { type: 'conjunction' }).format(rules),
    extra: details.join(''),
  });
}
