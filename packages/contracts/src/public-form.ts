import {
  canonicalEmail,
  checkPassword,
  EMAIL_MAX_LENGTH,
  type EmailProblem,
  findEmailProblem,
  type PasswordProblem,
} from '@katinails/domain';
import { z } from 'zod';
import { type Parsed, parseWith } from './parse.ts';

// Lo que comparten los formularios sin sesión: correo, contraseña nueva y ficha de Turnstile.

const TURNSTILE_TOKEN_MAX_LENGTH = 2048;

export type EmailFieldProblem = 'email_format' | `email_${EmailProblem}`;
export type PasswordFieldProblem = `password_${PasswordProblem}`;

const EMAIL_FORMAT = { error: 'email_format' satisfies EmailFieldProblem };

/** Falla con el problema que encuentra la regla del dominio. */
export const reject =
  (find: (value: string) => string | null) => (value: string, context: z.RefinementCtx<string>) => {
    const message = find(value);
    if (message !== null) context.addIssue({ code: 'custom', message });
  };

export const emailSchema = z
  .string(EMAIL_FORMAT)
  .transform(canonicalEmail)
  .superRefine(
    reject((value): EmailFieldProblem | null => {
      const found = findEmailProblem(value);
      return found && `email_${found}`;
    }),
  )
  .pipe(z.email(EMAIL_FORMAT).max(EMAIL_MAX_LENGTH, EMAIL_FORMAT));

interface PasswordForm {
  password: string;
  email: string;
  firstNames?: string;
  lastNames?: string;
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** Corre aunque otro campo tenga error: así se informan todos juntos. */
export const hasPassword = ({ value }: { value: unknown }) =>
  typeof (value as Partial<PasswordForm> | null)?.password === 'string';

/** Rechaza una contraseña nueva que no cumple las reglas o lleva un dato del formulario. */
export function rejectPassword(form: PasswordForm, context: z.RefinementCtx) {
  const [found] = checkPassword(form.password, {
    names: [text(form.firstNames), text(form.lastNames)],
    email: text(form.email),
  });
  if (!found) return;
  const message: PasswordFieldProblem = `password_${found}`;
  context.addIssue({ code: 'custom', path: ['password'], message });
}

export const turnstileTokenSchema = z.string().min(1).max(TURNSTILE_TOKEN_MAX_LENGTH);

/** Valida el formulario. Una ficha de Turnstile con mala forma es un captcha fallido. */
export function parsePublicForm<T>(
  schema: z.ZodType<T>,
  input: unknown,
): Parsed<T> | { ok: false; code: 'captcha_failed' } {
  const result = parseWith(schema, input);
  if (result.ok) return result;

  const fields = result.fields.filter((name) => name !== 'turnstileToken');
  // Solo falló la ficha de Turnstile: es un captcha fallido, no un formulario mal llenado.
  if (fields.length === 0 && result.fields.length > 0) return { ok: false, code: 'captcha_failed' };
  return { ...result, fields };
}
