export const AGE_DECLARATIONS = ['adult', 'minor_14_18'] as const;
export type AgeDeclaration = (typeof AGE_DECLARATIONS)[number];

export const CONSENT_TYPES = ['photos', 'promotions', 'health'] as const;
export type ConsentType = (typeof CONSENT_TYPES)[number];

export const LOCALES = ['es', 'en', 'pt'] as const;
export type Locale = (typeof LOCALES)[number];

interface RegisteredAccount {
  accountId: string;
  email: string;
  locale: Locale;
}

export interface RegistrationEvent {
  event: 'email_verification_requested';
  payload: RegisteredAccount;
}

/** Eventos del outbox que produce un registro. */
export function registrationEvents({
  accountId,
  email,
  locale,
}: RegisteredAccount): RegistrationEvent[] {
  return [{ event: 'email_verification_requested', payload: { accountId, email, locale } }];
}
