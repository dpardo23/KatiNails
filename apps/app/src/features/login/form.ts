import { type SignIn, signInSchema } from '@katinails/contracts';
import type { Resolver } from 'react-hook-form';
import { EMAIL_MESSAGES } from '../../lib/email-messages.ts';

export type LoginFormValues = Pick<SignIn, 'email' | 'password' | 'keepSession'>;

const MESSAGES = {
  ...EMAIL_MESSAGES,
  password_required: 'errors.passwordRequired',
  field_rejected: 'errors.fieldRejected',
} as const;
export type FieldMessage = (typeof MESSAGES)[keyof typeof MESSAGES];

const isEmailProblem = (code: string): code is keyof typeof EMAIL_MESSAGES =>
  Object.hasOwn(EMAIL_MESSAGES, code);

/** Cuerpo de `POST /sessions`. El orden es fijo: los mismos datos dan el mismo texto. */
export const toSignIn = (
  { email, password, keepSession }: LoginFormValues,
  turnstileToken: string,
): SignIn => ({ email, password, keepSession, turnstileToken });

/** Clave del texto de cada problema. Aquí no valen las reglas de una contraseña nueva. */
export function findProblems(values: LoginFormValues): {
  email?: FieldMessage;
  password?: FieldMessage;
} {
  const { error } = signInSchema.safeParse(toSignIn(values, 'pending'));
  const codeOf = (field: string) => error?.issues.find(({ path }) => path[0] === field)?.message;
  const email = values.email.trim() === '' ? 'email_required' : codeOf('email');
  const password = codeOf('password');
  return {
    ...(email && { email: MESSAGES[isEmailProblem(email) ? email : 'field_rejected'] }),
    ...(password && {
      password: MESSAGES[values.password === '' ? 'password_required' : 'field_rejected'],
    }),
  };
}

export const resolver: Resolver<LoginFormValues> = (values) => {
  const errors = Object.fromEntries(
    Object.entries(findProblems(values)).map(([name, message]) => [name, { type: message }]),
  );
  return Object.keys(errors).length === 0 ? { values, errors: {} } : { values: {}, errors };
};
