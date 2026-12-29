import { type Locale, VERIFICATION_CODE_LIFETIME_MINUTES } from '@katinails/domain';
import type { EmailCodeKind } from '../email-codes.ts';

const MINUTES = String(VERIFICATION_CODE_LIFETIME_MINUTES);

interface Text {
  subject: string;
  body: (code: string) => string;
}

// cspell:disable
const TEXTS: Record<EmailCodeKind, Record<Locale, Text>> = {
  email_verification: {
    es: {
      subject: 'Tu código de Katinails',
      body: (code) =>
        `Tu código es ${code}. Vence en ${MINUTES} min. Si no creaste una cuenta en Katinails, ignora este correo. Nunca te pediremos este código`,
    },
    en: {
      subject: 'Your Katinails code',
      body: (code) =>
        `Your code is ${code}. It expires in ${MINUTES} min. If you didn’t create a Katinails account, ignore this email. We’ll never ask you for this code`,
    },
    pt: {
      subject: 'Seu código da Katinails',
      body: (code) =>
        `Seu código é ${code}. Ele vence em ${MINUTES} min. Se você não criou uma conta na Katinails, ignore este email. Nunca pediremos este código a você`,
    },
  },
  password_reset: {
    es: {
      subject: 'Tu código para recuperar la contraseña',
      body: (code) =>
        `Tu código es ${code}. Vence en ${MINUTES} min. Si no lo pediste, ignora este correo. Nunca te pediremos este código`,
    },
    en: {
      subject: 'Your code to reset your password',
      body: (code) =>
        `Your code is ${code}. It expires in ${MINUTES} min. If you didn’t request it, ignore this email. We’ll never ask you for this code`,
    },
    pt: {
      subject: 'Seu código para recuperar a senha',
      body: (code) =>
        `Seu código é ${code}. Ele vence em ${MINUTES} min. Se você não pediu este código, ignore este email. Nunca pediremos este código a você`,
    },
  },
};
// cspell:enable

/** Correo con un código, según para qué es. */
export function codeMail(kind: EmailCodeKind, locale: Locale, code: string) {
  const { subject, body } = TEXTS[kind][locale];
  return { subject, text: body(code) };
}
