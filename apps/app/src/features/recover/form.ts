import { passwordResetRequestSchema } from '@katinails/contracts';
import { checkPassword } from '@katinails/domain';
import { isComplete } from '../../lib/code.ts';
import { EMAIL_MESSAGES } from '../../lib/email-messages.ts';
import { type PasswordIssue, passwordIssue } from '../../lib/password-issue.ts';

export const EMPTY_FORM = { email: '', code: '', password: '', confirmPassword: '' };
export type RecoverValues = typeof EMPTY_FORM;
export type FieldName = keyof RecoverValues;

/** Campos de cada paso, en el orden de la pantalla. */
export const STEP_FIELDS = {
  email: ['email'],
  code: ['code', 'password', 'confirmPassword'],
} as const satisfies Record<string, readonly FieldName[]>;
export type Step = keyof typeof STEP_FIELDS;
export const STEPS = ['email', 'code'] as const satisfies readonly Step[];

/** Contraseñas que ya rechazaron Have I Been Pwned y la API. Siguen marcadas hasta cambiarlas. */
export interface KnownAnswers {
  breached?: string;
  rejected?: string | undefined;
}

type EmailMessage = (typeof EMAIL_MESSAGES)[keyof typeof EMAIL_MESSAGES];

/** Lo que falta corregir: la clave del texto o, en la contraseña, el problema con sus partes. */
interface FieldIssues {
  email?: EmailMessage;
  code?: 'errors.codeIncomplete';
  password?: PasswordIssue;
  confirmPassword?: 'recover.confirmPassword' | 'errors.passwordsDiffer';
}

function emailIssue(email: string): EmailMessage | undefined {
  if (email.trim() === '') return EMAIL_MESSAGES.email_required;
  const form = { email, turnstileToken: 'pending' };
  const code = passwordResetRequestSchema.safeParse(form).error?.issues[0]?.message;
  if (code === undefined) return undefined;
  return Object.hasOwn(EMAIL_MESSAGES, code)
    ? EMAIL_MESSAGES[code as keyof typeof EMAIL_MESSAGES]
    : EMAIL_MESSAGES.email_format;
}

function newPasswordIssue(
  { email, password }: RecoverValues,
  { breached, rejected }: KnownAnswers,
): PasswordIssue | undefined {
  // El nombre y el celular solo los conoce la API.
  const [problem] = checkPassword(password, { names: [], email });
  if (problem) return passwordIssue(`password_${problem}`, password);
  if (password === rejected) return passwordIssue('password_personal', password);
  if (password === breached) return passwordIssue('password_breached', password);
  return undefined;
}

function confirmIssue({ password, confirmPassword }: RecoverValues) {
  if (confirmPassword === '') return 'recover.confirmPassword';
  return confirmPassword === password ? undefined : 'errors.passwordsDiffer';
}

/** Lo que falta corregir en cada campo. */
export function findIssues(values: RecoverValues, known: KnownAnswers = {}): FieldIssues {
  const email = emailIssue(values.email);
  const password = newPasswordIssue(values, known);
  const confirmPassword = confirmIssue(values);
  return {
    ...(email && { email }),
    ...(!isComplete(values.code) && { code: 'errors.codeIncomplete' }),
    ...(password && { password }),
    ...(confirmPassword && { confirmPassword }),
  };
}
