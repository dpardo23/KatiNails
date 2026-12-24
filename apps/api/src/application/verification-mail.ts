import { type Locale, VERIFICATION_CODE_LIFETIME_MINUTES } from '@katinails/domain';

const MINUTES = String(VERIFICATION_CODE_LIFETIME_MINUTES);

// cspell:disable
const TEXTS: Record<Locale, { subject: string; body: (code: string) => string }> = {
  es: {
    subject: 'Tu código de Katinails',
    body: (code) =>
      `Tu código es ${code}. Vence en ${MINUTES} min. Si no creaste una cuenta en Katinails, ignora este correo. Nunca te pediremos este código`,
  },
  en: {
    subject: 'Your Katinails code',
    body: (code) =>
      `Your code is ${code}. It expires in ${MINUTES} min. If you did not create a Katinails account, ignore this email. We will never ask you for this code`,
  },
  pt: {
    subject: 'Seu código da Katinails',
    body: (code) =>
      `Seu código é ${code}. Ele vence em ${MINUTES} min. Se você não criou uma conta na Katinails, ignore este e-mail. Nunca pediremos este código a você`,
  },
};
// cspell:enable

/** Correo con el código para verificar la dirección. */
export function verificationMail(locale: Locale, code: string) {
  const { subject, body } = TEXTS[locale];
  return { subject, text: body(code) };
}
