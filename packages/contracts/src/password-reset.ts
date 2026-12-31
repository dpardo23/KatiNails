import { z } from 'zod/mini';
import { codeSchema } from './email-verification.ts';
import {
  emailSchema,
  hasPassword,
  parsePublicForm,
  rejectPassword,
  turnstileTokenSchema,
} from './public-form.ts';

/** Cuerpo de `POST /password-resets`. */
export const passwordResetRequestSchema = z.strictObject({
  email: emailSchema,
  turnstileToken: turnstileTokenSchema,
});
export type PasswordResetRequest = z.output<typeof passwordResetRequestSchema>;

/**
 * Cuerpo de `POST /password-resets/confirm`. La contraseña se compara aquí solo con el correo: el
 * nombre y el celular los conoce la API.
 */
export const passwordResetSchema = z
  .strictObject({
    email: emailSchema,
    code: codeSchema,
    password: z.string(),
    turnstileToken: turnstileTokenSchema,
  })
  .check(z.superRefine(rejectPassword, { when: hasPassword }));
export type PasswordReset = z.output<typeof passwordResetSchema>;

export const passwordResetResponseSchema = z.object({ passwordChanged: z.literal(true) });
export type PasswordResetResponse = z.infer<typeof passwordResetResponseSchema>;

export const parsePasswordResetRequest = (input: unknown) =>
  parsePublicForm(passwordResetRequestSchema, input);
export const parsePasswordReset = (input: unknown) => parsePublicForm(passwordResetSchema, input);
