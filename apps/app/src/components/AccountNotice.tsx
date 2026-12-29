import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useMatch, useRouter } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { accountNoticeQuery, setAccountNotice } from '../lib/account-notice.ts';
import { AlertIcon, CheckIcon } from './icons.tsx';

/** Se ve en la pantalla a la que llega, y se va con ella. */
function AccountClaimed() {
  const { t } = useTranslation();
  const router = useRouter();
  const queryClient = useQueryClient();

  useEffect(
    () =>
      router.subscribe('onBeforeNavigate', ({ pathChanged }) => {
        if (pathChanged) void setAccountNotice(queryClient, null);
      }),
    [router, queryClient],
  );

  return (
    <div className="notice notice-success enter relative z-1 mx-4 mt-2 flex max-w-2xl gap-2 md:mx-8 lg:mx-12">
      <CheckIcon className="icon-line text-success" />
      <p className="min-w-0 text-pretty">{t('google.accountClaimed')}</p>
    </div>
  );
}

/** Aviso sobre la cuenta: no se pudo abrir porque no tiene rol, cambió su contraseña o la tomó con Google. */
export function AccountNotice() {
  const { t } = useTranslation();
  const { data: notice } = useQuery(accountNoticeQuery);
  const isOnLogin = useMatch({ from: '/login', shouldThrow: false }) !== undefined;
  const isOnRegister = useMatch({ from: '/register', shouldThrow: false }) !== undefined;
  return (
    <>
      {notice?.kind === 'role_missing' ? (
        <div
          role="alert"
          className="notice enter relative z-1 mx-4 mt-2 flex max-w-2xl gap-2 md:mx-8 lg:mx-12"
        >
          <AlertIcon className="icon-line text-danger" />
          <p className="min-w-0 wrap-anywhere">
            {t('errors.roleMissing', { requestId: notice.code })}
          </p>
        </div>
      ) : null}
      {/* El contenedor siempre está para que el lector de pantalla lo anuncie. En PC va sobre el
          formulario, en su mitad de la pantalla. */}
      <div role="status" className="relative z-1 lg:ml-[50%]">
        {notice?.kind === 'password_changed' && isOnLogin ? (
          <div className="mx-auto max-w-md px-4 pt-2 md:px-0">
            <div className="notice enter flex gap-2 border-success-line bg-success-soft">
              <CheckIcon className="icon-line text-success" />
              <p className="min-w-0 text-pretty">{t('recover.success')}</p>
            </div>
          </div>
        ) : null}
      </div>
      {/* El aviso se pone antes de salir del formulario: ahí todavía no. */}
      <div role="status">
        {notice?.kind === 'account_claimed' && !isOnLogin && !isOnRegister ? (
          <AccountClaimed />
        ) : null}
      </div>
    </>
  );
}
