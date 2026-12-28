import type { RegistrationProblem } from '@katinails/contracts';

/** Texto de cada problema del correo. */
export const EMAIL_MESSAGES = {
  email_required: 'errors.emailRequired',
  email_missing_at: 'errors.emailMissingAt',
  email_missing_domain: 'errors.emailMissingDomain',
  email_format: 'errors.emailFormat',
} as const satisfies Partial<Record<RegistrationProblem | 'email_required', string>>;
