import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { accountNoticeQuery } from '../lib/email-verification.ts';
import { AlertIcon } from './icons.tsx';

/** Aviso fijo sobre la cuenta: falta verificar el correo, o no tiene rol y no se pudo abrir. */
export function AccountNotice() {
  const { t } = useTranslation();
  const { data: notice } = useQuery(accountNoticeQuery);
  if (!notice) return null;
  if (notice.kind === 'role_missing') {
    return (
      <div
        role="alert"
        className="notice enter relative z-1 mx-4 mt-2 flex max-w-2xl gap-2 md:mx-8 lg:mx-12"
      >
        <AlertIcon className="icon-line text-danger" />
        <p className="min-w-0 wrap-anywhere">
          {t('errors.roleMissing', { requestId: notice.code })}
        </p>
      </div>
    );
  }
  return (
    <aside
      aria-label={t('verifyEmail.label')}
      className="relative z-1 mx-4 mt-2 max-w-2xl border-l-4 border-brand bg-brand-soft px-4 py-3 wrap-anywhere md:mx-8 lg:mx-12"
    >
      <p className="font-semibold">{t('verifyEmail.title')}</p>
      <p>{t('verifyEmail.body', { email: notice.email })}</p>
    </aside>
  );
}
