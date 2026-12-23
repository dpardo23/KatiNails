import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { unverifiedEmailQuery } from '../lib/email-verification.ts';

/** Aviso fijo mientras la clienta con sesión no verifica su correo. */
export function VerifyEmailNotice() {
  const { t } = useTranslation();
  const { data: email } = useQuery(unverifiedEmailQuery);
  if (!email) return null;
  return (
    <aside
      aria-label={t('verifyEmail.label')}
      className="relative z-1 mx-4 mt-2 max-w-2xl border-l-4 border-brand bg-brand-soft px-4 py-3 wrap-anywhere md:mx-8 lg:mx-12"
    >
      <p className="font-semibold">{t('verifyEmail.title')}</p>
      <p>{t('verifyEmail.body', { email })}</p>
    </aside>
  );
}
