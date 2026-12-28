import { z } from 'zod';
import { emailSchema, parsePublicForm, turnstileTokenSchema } from './public-form.ts';
import { registrationResponseSchema } from './registration.ts';

/** Amplio: una cuenta vieja puede no cumplir las reglas de hoy. */
const PASSWORD_INPUT_MAX_LENGTH = 256;

/** Cuerpo de `POST /sessions`. */
export const signInSchema = z.strictObject({
  email: emailSchema,
  password: z.string().min(1).max(PASSWORD_INPUT_MAX_LENGTH),
  keepSession: z.boolean(),
  turnstileToken: turnstileTokenSchema,
});
export type SignIn = z.output<typeof signInSchema>;

export const parseSignIn = (input: unknown) => parsePublicForm(signInSchema, input);

export const signInResponseSchema = registrationResponseSchema.extend({
  emailVerified: z.boolean(),
});
export type SignInResponse = z.infer<typeof signInResponseSchema>;
