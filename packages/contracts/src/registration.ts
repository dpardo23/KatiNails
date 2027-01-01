import {
  AGE_DECLARATIONS,
  findNameProblem,
  FIRST_NAMES_MAX_LENGTH,
  LAST_NAMES_MAX_LENGTH,
  LOCALES,
  type NameProblem,
  normalizeName,
} from '@katinails/domain';
import { z } from 'zod/mini';
import {
  type EmailFieldProblem,
  emailSchema,
  hasPassword,
  parsePublicForm,
  type PasswordFieldProblem,
  reject,
  rejectPassword,
  turnstileTokenSchema,
} from './public-form.ts';

/** Motivo de cada campo rechazado: es el `message` de su error. */
export type RegistrationProblem =
  | `name_${NameProblem}`
  | EmailFieldProblem
  | 'age_required'
  | 'legal_required'
  | PasswordFieldProblem;

const problem = (code: RegistrationProblem) => ({ error: code });

const namesSchema = (maxLength: number) =>
  z.pipe(z.string(problem('name_required')), z.transform(normalizeName)).check(
    reject((value): RegistrationProblem | null => {
      const found = findNameProblem(value, maxLength);
      return found && `name_${found}`;
    }),
  );

/** Los campos, sin la regla que compara la contraseña con los demás. */
export const formSchema = z.strictObject({
  firstNames: namesSchema(FIRST_NAMES_MAX_LENGTH),
  lastNames: namesSchema(LAST_NAMES_MAX_LENGTH),
  email: emailSchema,
  password: z.string(problem('password_incomplete')),
  ageDeclaration: z.enum(AGE_DECLARATIONS, problem('age_required')),
  acceptLegal: z.literal(true, problem('legal_required')),
  keepSession: z.boolean(),
  locale: z.enum(LOCALES),
  turnstileToken: turnstileTokenSchema,
});

/** Formulario del registro. Normaliza los nombres y el correo; un campo de más lo rechaza. */
export const registrationSchema = formSchema.check(
  z.superRefine(rejectPassword, { when: hasPassword }),
);

/** Lo que envía la app. */
export type RegistrationInput = z.input<typeof registrationSchema>;
/** Lo que usa la API, ya normalizado. */
export type Registration = z.output<typeof registrationSchema>;

export const parseRegistration = (input: unknown) => parsePublicForm(registrationSchema, input);

/** Sesión con solo lo que necesita el cliente de Supabase: lo demás se descarta. */
export const sessionSchema = z.object({
  access_token: z.string().check(z.minLength(1)),
  refresh_token: z.string().check(z.minLength(1)),
  expires_in: z.number(),
  expires_at: z.number(),
  token_type: z.string().check(z.minLength(1)),
});
export type Session = z.infer<typeof sessionSchema>;

export const registrationResponseSchema = z.object({
  session: sessionSchema,
  accountId: z.uuid(),
  email: z.string(),
  emailVerified: z.literal(false),
});
export type RegistrationResponse = z.infer<typeof registrationResponseSchema>;
