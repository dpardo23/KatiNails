import type { RegistrationInput } from '@katinails/contracts';
import type { AgeDeclaration, Locale } from '@katinails/domain';

export interface RegisterFormValues {
  firstNames: string;
  lastNames: string;
  email: string;
  password: string;
  /** `null` o vacío mientras no elige. */
  ageDeclaration: AgeDeclaration | '' | null;
  acceptLegal: boolean;
  keepSession: boolean;
}

/** Campos que pueden mostrar un error, en el orden de la pantalla. */
export const FIELD_NAMES = [
  'firstNames',
  'lastNames',
  'email',
  'password',
  'ageDeclaration',
  'acceptLegal',
] as const satisfies readonly (keyof RegisterFormValues)[];
export type FieldName = (typeof FIELD_NAMES)[number];

export const isFieldName = (name: string): name is FieldName =>
  (FIELD_NAMES as readonly string[]).includes(name);

export function emptyForm(keepSession: boolean): RegisterFormValues {
  return {
    firstNames: '',
    lastNames: '',
    email: '',
    password: '',
    ageDeclaration: '',
    acceptLegal: false,
    keepSession,
  };
}

/** Cuerpo del comando. El orden de los campos es fijo: los mismos datos dan el mismo texto. */
export function toRegistration(
  values: RegisterFormValues,
  extra: { locale: Locale; turnstileToken: string },
): Record<keyof RegistrationInput, unknown> {
  return {
    firstNames: values.firstNames,
    lastNames: values.lastNames,
    email: values.email,
    password: values.password,
    ageDeclaration: values.ageDeclaration,
    acceptLegal: values.acceptLegal,
    keepSession: values.keepSession,
    locale: extra.locale,
    turnstileToken: extra.turnstileToken,
  };
}
