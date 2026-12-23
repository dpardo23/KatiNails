import {
  AGE_DECLARATIONS,
  canonicalEmail,
  checkPassword,
  EMAIL_MAX_LENGTH,
  type EmailProblem,
  findEmailProblem,
  findNameProblem,
  FIRST_NAMES_MAX_LENGTH,
  LAST_NAMES_MAX_LENGTH,
  LOCALES,
  type NameProblem,
  normalizeName,
  type PasswordProblem,
} from '@katinails/domain';
import { z } from 'zod';

const TURNSTILE_TOKEN_MAX_LENGTH = 2048;

/** Motivo de cada campo rechazado: es el `message` de su error. */
export type RegistrationProblem =
  | `name_${NameProblem}`
  | 'email_format'
  | `email_${EmailProblem}`
  | 'age_required'
  | 'legal_required'
  | `password_${PasswordProblem}`;

const problem = (code: RegistrationProblem) => ({ error: code });

/** Falla con el problema que encuentra la regla del dominio. */
const reject =
  (find: (value: string) => RegistrationProblem | null) =>
  (value: string, context: z.RefinementCtx<string>) => {
    const message = find(value);
    if (message !== null) context.addIssue({ code: 'custom', message });
  };

const namesSchema = (maxLength: number) =>
  z
    .string(problem('name_required'))
    .transform(normalizeName)
    .superRefine(
      reject((value) => {
        const found = findNameProblem(value, maxLength);
        return found && `name_${found}`;
      }),
    );

const emailSchema = z
  .string(problem('email_format'))
  .transform(canonicalEmail)
  .superRefine(
    reject((value) => {
      const found = findEmailProblem(value);
      return found && `email_${found}`;
    }),
  )
  .pipe(z.email(problem('email_format')).max(EMAIL_MAX_LENGTH, problem('email_format')));

const formSchema = z.strictObject({
  firstNames: namesSchema(FIRST_NAMES_MAX_LENGTH),
  lastNames: namesSchema(LAST_NAMES_MAX_LENGTH),
  email: emailSchema,
  password: z.string(problem('password_incomplete')),
  ageDeclaration: z.enum(AGE_DECLARATIONS, problem('age_required')),
  acceptLegal: z.literal(true, problem('legal_required')),
  keepSession: z.boolean(),
  locale: z.enum(LOCALES),
  turnstileToken: z.string().min(1).max(TURNSTILE_TOKEN_MAX_LENGTH),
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

type ParsedRegistration =
  | { ok: true; data: Registration }
  | { ok: false; code: 'validation_failed'; fields: string[] }
  | { ok: false; code: 'captcha_failed' };

function fieldNames(issue: z.core.$ZodIssue): string[] {
  const [name] = issue.path;
  if (name !== undefined) return [String(name)];
  return issue.code === 'unrecognized_keys' ? issue.keys : [];
}

/** Valida el formulario. Una ficha de Turnstile con mala forma es un captcha fallido. */
export function parseRegistration(input: unknown): ParsedRegistration {
  const result = registrationSchema.safeParse(input);
  if (result.success) return { ok: true, data: result.data };

  const names = result.error.issues.flatMap(fieldNames);
  const fields = [...new Set(names)].filter((name) => name !== 'turnstileToken');
  // Solo falló la ficha de Turnstile: es un captcha fallido, no un formulario mal llenado.
  if (fields.length === 0 && names.length > 0) return { ok: false, code: 'captcha_failed' };
  return { ok: false, code: 'validation_failed', fields };
}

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
