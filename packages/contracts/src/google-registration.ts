import { isValidPhone, type NameProblem } from '@katinails/domain';
import { z } from 'zod/mini';
import { parseWith } from './parse.ts';
import { reject } from './public-form.ts';
import { formSchema } from './registration.ts';

/** Motivo de cada campo rechazado: es el `message` de su error. */
export type GoogleRegistrationProblem =
  `name_${NameProblem}` | 'phone_format' | 'age_required' | 'legal_required';

const PHONE_FORMAT = { error: 'phone_format' satisfies GoogleRegistrationProblem };

/** Cuerpo de `POST /google-registrations`. El correo sale de la sesión, nunca del cuerpo. */
export const googleRegistrationSchema = z.extend(
  z.pick(formSchema, {
    firstNames: true,
    lastNames: true,
    ageDeclaration: true,
    acceptLegal: true,
    locale: true,
  }),
  {
    /** En formato E.164. Se puede dar después. */
    phone: z.optional(
      z
        .string(PHONE_FORMAT)
        .check(reject((value) => (isValidPhone(value) ? null : PHONE_FORMAT.error))),
    ),
  },
);

/** Lo que envía la app. */
export type GoogleRegistrationInput = z.input<typeof googleRegistrationSchema>;
/** Lo que usa la API, ya normalizado. */
export type GoogleRegistration = z.output<typeof googleRegistrationSchema>;

export const parseGoogleRegistration = (input: unknown) =>
  parseWith(googleRegistrationSchema, input);

export const googleRegistrationResponseSchema = z.object({
  /** `false` si falta el celular: se pide antes de reservar. */
  profileComplete: z.boolean(),
});
export type GoogleRegistrationResponse = z.infer<typeof googleRegistrationResponseSchema>;
