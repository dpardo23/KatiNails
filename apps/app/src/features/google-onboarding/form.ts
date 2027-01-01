import { type GoogleRegistrationProblem, googleRegistrationSchema } from '@katinails/contracts';
import { type Locale, type PhoneCountryCode, toE164 } from '@katinails/domain';
import type { Resolver } from 'react-hook-form';
import type { RegisterFormValues } from '../register/form-values.ts';
import { detailsOf, toFieldError } from '../register/resolver.ts';

/** Los nombres, la edad y la aceptación se llaman igual que en el registro: usan sus mismos campos. */
export interface OnboardingFormValues extends Pick<
  RegisterFormValues,
  'firstNames' | 'lastNames' | 'ageDeclaration' | 'acceptLegal'
> {
  phoneCountry: PhoneCountryCode;
  phoneNumber: string;
}

/** Campos que pueden mostrar un error, en el orden de la pantalla. */
export const FIELD_NAMES = [
  'firstNames',
  'lastNames',
  'phoneNumber',
  'ageDeclaration',
  'acceptLegal',
] as const satisfies readonly (keyof OnboardingFormValues)[];
export type FieldName = (typeof FIELD_NAMES)[number];

/** Problemas del celular. `field_rejected`: la API no dijo por qué. */
export type PhoneProblem = 'phone_format' | 'phone_taken' | 'field_rejected';

interface Issue {
  problem: Exclude<GoogleRegistrationProblem, 'phone_format'> | PhoneProblem;
  details: readonly string[];
}

/** Lo que la API ya respondió sobre lo escrito. Vale hasta que la persona lo cambia. */
export interface KnownAnswers {
  takenPhone?: string | undefined;
  rejected?: Partial<Record<FieldName, unknown>>;
}

export const initialForm = (names: {
  firstNames: string;
  lastNames: string;
}): OnboardingFormValues => ({
  firstNames: names.firstNames,
  lastNames: names.lastNames,
  phoneCountry: 'BO',
  phoneNumber: '',
  ageDeclaration: '',
  acceptLegal: false,
});

/** Celular completo, o `undefined` si no escribió ninguno. */
export function phoneOf({ phoneCountry, phoneNumber }: OnboardingFormValues): string | undefined {
  const isEmpty = toE164(phoneCountry, phoneNumber) === toE164(phoneCountry, '');
  return isEmpty ? undefined : toE164(phoneCountry, phoneNumber);
}

/** Cuerpo del comando. El orden de los campos es fijo: los mismos datos dan el mismo texto. */
export const toGoogleRegistration = (values: OnboardingFormValues, locale: Locale) => ({
  firstNames: values.firstNames,
  lastNames: values.lastNames,
  // Sin celular, `JSON.stringify` deja el campo afuera.
  phone: phoneOf(values),
  ageDeclaration: values.ageDeclaration,
  acceptLegal: values.acceptLegal,
  locale,
});

/** Campo de la pantalla que muestra el error de uno de la API. */
export function fieldOf(apiField: string): FieldName | undefined {
  const name = apiField === 'phone' ? 'phoneNumber' : apiField;
  return FIELD_NAMES.find((field) => field === name);
}

/** Lo que la API vio de un campo: el celular va con su país. */
export const valueOf = (values: OnboardingFormValues, name: FieldName) =>
  name === 'phoneNumber' ? phoneOf(values) : values[name];

type Issues = Partial<Record<FieldName, Issue>>;

function schemaIssues(values: OnboardingFormValues): Issues {
  const issues: Issues = {};
  // El idioma no lo escribe la persona: aquí solo completa el esquema.
  const { error } = googleRegistrationSchema.safeParse(toGoogleRegistration(values, 'es'));
  for (const { path, message } of error?.issues ?? []) {
    const field = fieldOf(String(path[0]));
    if (!field) continue;
    const problem = message as GoogleRegistrationProblem;
    const details = problem === 'phone_format' ? [] : detailsOf(problem, String(values[field]));
    issues[field] ??= { problem, details };
  }
  return issues;
}

/** Problema de cada campo: primero las reglas compartidas, después las respuestas conocidas. */
export function findIssues(values: OnboardingFormValues, known: KnownAnswers = {}): Issues {
  const issues = schemaIssues(values);
  const phone = phoneOf(values);
  if (phone !== undefined && phone === known.takenPhone) {
    issues.phoneNumber ??= { problem: 'phone_taken', details: [] };
  }
  for (const name of FIELD_NAMES) {
    if (
      known.rejected &&
      name in known.rejected &&
      known.rejected[name] === valueOf(values, name)
    ) {
      issues[name] ??= { problem: 'field_rejected', details: [] };
    }
  }
  return issues;
}

/** El primer campo con problema, en el orden de la pantalla. */
export const firstOf = (names: readonly string[]) =>
  FIELD_NAMES.find((field) => names.includes(field));

export const createResolver =
  (known: KnownAnswers): Resolver<OnboardingFormValues> =>
  (values) => {
    const issues = Object.entries(findIssues(values, known));
    if (issues.length === 0) return { values, errors: {} };
    const errors = issues.map(([name, issue]) => [name, toFieldError(issue)] as const);
    return { values: {}, errors: Object.fromEntries(errors) };
  };
