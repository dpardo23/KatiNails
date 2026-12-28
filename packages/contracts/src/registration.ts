import {
  AGE_DECLARATIONS,
  checkPassword,
  findNameProblem,
  FIRST_NAMES_MAX_LENGTH,
  LAST_NAMES_MAX_LENGTH,
  LOCALES,
  type NameProblem,
  normalizeName,
  type PasswordProblem,
} from '@katinails/domain';
import { z } from 'zod';
import {
  type EmailFieldProblem,
  emailSchema,
  parsePublicForm,
  reject,
  turnstileTokenSchema,
} from './public-form.ts';

/** Motivo de cada campo rechazado: es el `message` de su error. */
export type RegistrationProblem =
  | `name_${NameProblem}`
  | EmailFieldProblem
  | 'age_required'
  | 'legal_required'
  | `password_${PasswordProblem}`;

const problem = (code: RegistrationProblem) => ({ error: code });

const namesSchema = (maxLength: number) =>
  z
    .string(problem('name_required'))
    .transform(normalizeName)
    .superRefine(
      reject((value): RegistrationProblem | null => {
        const found = findNameProblem(value, maxLength);
        return found && `name_${found}`;
      }),
    );

const formSchema = z.strictObject({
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

type Form = z.output<typeof formSchema>;

const text = (value: unknown) => (typeof value === 'string' ? value : '');

/** Corre aunque otro campo tenga error: así se informan todos juntos. */
const hasPassword = ({ value }: { value: unknown }) =>
  typeof (value as Partial<Form> | null)?.password === 'string';

/** Formulario del registro. Normaliza los nombres y el correo; un campo de más lo rechaza. */
export const registrationSchema = formSchema.superRefine(
  (form, context) => {
    const [found] = checkPassword(form.password, {
      names: [text(form.firstNames), text(form.lastNames)],
      email: text(form.email),
    });
    if (!found) return;
    context.addIssue({ code: 'custom', path: ['password'], message: `password_${found}` });
  },
  { when: hasPassword },
);

/** Lo que envía la app. */
export type RegistrationInput = z.input<typeof registrationSchema>;
/** Lo que usa la API, ya normalizado. */
export type Registration = z.output<typeof registrationSchema>;

export const parseRegistration = (input: unknown) => parsePublicForm(registrationSchema, input);

/** Sesión con solo lo que necesita el cliente de Supabase: lo demás se descarta. */
export const sessionSchema = z.object({
  access_token: z.string().min(1),
  refresh_token: z.string().min(1),
  expires_in: z.number(),
  expires_at: z.number(),
  token_type: z.string().min(1),
});
export type Session = z.infer<typeof sessionSchema>;

export const registrationResponseSchema = z.object({
  session: sessionSchema,
  accountId: z.uuid(),
  email: z.string(),
  emailVerified: z.literal(false),
});
export type RegistrationResponse = z.infer<typeof registrationResponseSchema>;
