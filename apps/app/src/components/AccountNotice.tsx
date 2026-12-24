import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { accountNoticeQuery } from '../lib/account-notice.ts';
import { AlertIcon } from './icons.tsx';

/** Aviso de que la cuenta no tiene rol y no se pudo abrir. */
export function AccountNotice() {
  const { t } = useTranslation();
  const { data: notice } = useQuery(accountNoticeQuery);
  if (notice?.kind !== 'role_missing') return null;
  return (
    <div
      role="alert"
      className="notice enter relative z-1 mx-4 mt-2 flex max-w-2xl gap-2 md:mx-8 lg:mx-12"
    >
      <AlertIcon className="icon-line text-danger" />
      <p className="min-w-0 wrap-anywhere">{t('errors.roleMissing', { requestId: notice.code })}</p>
    </div>
  );
}
