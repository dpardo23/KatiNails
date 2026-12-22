import {
  AGE_DECLARATIONS,
  canonicalEmail,
  checkPassword,
  EMAIL_MAX_LENGTH,
  hasLastName,
  isValidName,
  isValidPhone,
  LOCALES,
  normalizeName,
  type PasswordProblem,
} from '@katinails/domain';
import { z } from 'zod';

const TURNSTILE_TOKEN_MAX_LENGTH = 2048;

/** Motivo de cada campo rechazado: es el `message` de su error. */
export type RegistrationProblem =
  | 'name_letters'
  | 'last_name_required'
  | 'phone_format'
  | 'email_format'
  | 'age_required'
  | 'legal_required'
  | `password_${PasswordProblem}`;

const problem = (code: RegistrationProblem) => ({ error: code });

const nameSchema = z.string(problem('name_letters')).transform(normalizeName);

const lastNameSchema = nameSchema
  .refine((name) => name === '' || isValidName(name), problem('name_letters'))
  .default('');

const formSchema = z.strictObject({
  firstNames: nameSchema.refine(isValidName, problem('name_letters')),
  paternalLastName: lastNameSchema,
  maternalLastName: lastNameSchema,
  phone: z.string(problem('phone_format')).refine(isValidPhone, problem('phone_format')),
  email: z
    .string(problem('email_format'))
    .transform(canonicalEmail)
    .pipe(z.email(problem('email_format')).max(EMAIL_MAX_LENGTH, problem('email_format'))),
  password: z.string(problem('password_too_short')),
  ageDeclaration: z.enum(AGE_DECLARATIONS, problem('age_required')),
  acceptLegal: z.literal(true, problem('legal_required')),
  consents: z.strictObject({
    photos: z.boolean(),
    promotions: z.boolean(),
    health: z.boolean(),
  }),
  keepSession: z.boolean(),
  locale: z.enum(LOCALES),
  turnstileToken: z.string().min(1).max(TURNSTILE_TOKEN_MAX_LENGTH),
});

type Form = z.output<typeof formSchema>;

const text = (value: unknown) => (typeof value === 'string' ? value : '');

function passwordProblems(form: Form): PasswordProblem[] {
  return checkPassword(form.password, {
    names: [form.firstNames, form.paternalLastName, form.maternalLastName].map(text),
    email: text(form.email),
    phone: text(form.phone),
  });
}

/** `when`: la regla corre aunque otro campo tenga error, así se informan todos juntos. */
function whenText(...names: (keyof Form)[]) {
  return ({ value }: { value: unknown }) =>
    typeof value === 'object' &&
    value !== null &&
    names.every((name) => typeof (value as Partial<Form>)[name] === 'string');
}

const lacks = (code: PasswordProblem) => (form: Form) => !passwordProblems(form).includes(code);
const onPassword = (code: PasswordProblem) => ({
  path: ['password'],
  when: whenText('password'),
  ...problem(`password_${code}`),
});

/** Formulario del registro. Normaliza los nombres y el correo; un campo de más lo rechaza. */
export const registrationSchema = formSchema
  .refine((form) => hasLastName(form.paternalLastName, form.maternalLastName), {
    path: ['lastName'],
    when: whenText('paternalLastName', 'maternalLastName'),
    ...problem('last_name_required'),
  })
  .refine(lacks('too_short'), onPassword('too_short'))
  .refine(lacks('too_long'), onPassword('too_long'))
  .refine(lacks('personal'), onPassword('personal'));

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
