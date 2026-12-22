import type { RegistrationInput } from '@katinails/contracts';
import { type AgeDeclaration, type Locale, type PhoneCountryCode, toE164 } from '@katinails/domain';

export interface RegisterFormValues {
  firstNames: string;
  paternalLastName: string;
  maternalLastName: string;
  phoneCountry: PhoneCountryCode;
  phoneNumber: string;
  email: string;
  password: string;
  passwordConfirm: string;
  /** `null` o vacío mientras no elige. */
  ageDeclaration: AgeDeclaration | '' | null;
  consents: RegistrationInput['consents'];
  acceptLegal: boolean;
  keepSession: boolean;
}

/** Campos que pueden mostrar un error, en el orden de la pantalla. */
export const FIELD_NAMES = [
  'firstNames',
  'paternalLastName',
  'maternalLastName',
  'phoneNumber',
  'email',
  'password',
  'passwordConfirm',
  'ageDeclaration',
  'acceptLegal',
] as const satisfies readonly (keyof RegisterFormValues)[];
export type FieldName = (typeof FIELD_NAMES)[number];

export function emptyForm(keepSession: boolean): RegisterFormValues {
  return {
    firstNames: '',
    paternalLastName: '',
    maternalLastName: '',
    phoneCountry: 'BO',
    phoneNumber: '',
    email: '',
    password: '',
    passwordConfirm: '',
    ageDeclaration: '',
    consents: { photos: false, promotions: false, health: false },
    acceptLegal: false,
    keepSession,
  };
}

export const formPhone = ({ phoneCountry, phoneNumber }: RegisterFormValues) =>
  toE164(phoneCountry, phoneNumber);

/** Cuerpo del comando. El orden de los campos es fijo: los mismos datos dan el mismo texto. */
export function toRegistration(
  values: RegisterFormValues,
  extra: { locale: Locale; turnstileToken: string },
): Record<keyof RegistrationInput, unknown> {
  const { photos, promotions, health } = values.consents;
  return {
    firstNames: values.firstNames,
    paternalLastName: values.paternalLastName,
    maternalLastName: values.maternalLastName,
    phone: formPhone(values),
    email: values.email,
    password: values.password,
    ageDeclaration: values.ageDeclaration,
    acceptLegal: values.acceptLegal,
    consents: { photos, promotions, health },
    keepSession: values.keepSession,
    locale: extra.locale,
    turnstileToken: extra.turnstileToken,
  };
}

/** Campo de la pantalla que muestra el error de cada campo del comando. */
const FIELD_OF: Partial<Record<string, FieldName>> = {
  firstNames: 'firstNames',
  paternalLastName: 'paternalLastName',
  maternalLastName: 'maternalLastName',
  // En el último de los dos: al salir del primero todavía puede escribir el segundo.
  lastName: 'maternalLastName',
  phone: 'phoneNumber',
  email: 'email',
  password: 'password',
  ageDeclaration: 'ageDeclaration',
  acceptLegal: 'acceptLegal',
};

export const fieldOf = (registrationField: string): FieldName | undefined =>
  FIELD_OF[registrationField];
