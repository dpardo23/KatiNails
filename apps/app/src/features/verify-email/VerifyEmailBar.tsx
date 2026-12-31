import { useQuery } from '@tanstack/react-query';
import { useMatch } from '@tanstack/react-router';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { MailIcon } from '../../components/icons.tsx';
import { accountNoticeQuery } from '../../lib/account-notice.ts';
import { VerifyEmailDialog } from './VerifyEmailDialog.tsx';

/** El botón que abrió el diálogo ya no existe: sin esto, el foco volvería al inicio del documento. */
function focusPage() {
  const main = document.querySelector('main');
  if (!main) return;
  main.tabIndex = -1;
  main.focus({ preventScroll: true });
}

/** Aviso fijo abajo, sin forma de cerrarlo, y el diálogo que abre. */
export function VerifyEmailBar() {
  const { t } = useTranslation();
  const { data: notice } = useQuery(accountNoticeQuery);
  const isOnCodePage = useMatch({ from: '/verify-email', shouldThrow: false }) !== undefined;
  // Ahí también hay un botón fijo abajo, y es la única acción.
  const isOnLegalPage = useMatch({ from: '/legal-update', shouldThrow: false }) !== undefined;
  const [isOpen, setIsOpen] = useState(false);
  const close = () => {
    setIsOpen(false);
  };
  const finish = () => {
    close();
    focusPage();
  };
  return (
    <>
      {notice?.kind === 'unverified_email' && !isOnCodePage && !isOnLegalPage ? (
        <aside aria-label={t('verifyEmail.label')} className="bottom-bar enter">
          <span className="hidden size-10 shrink-0 items-center justify-center rounded-full bg-selected text-brand md:flex">
            <MailIcon className="size-5" />
          </span>
          <p className="min-w-0 flex-1 font-medium text-balance md:flex-none">
            {t('verifyEmail.banner')}
          </p>
          <button
            type="button"
            onClick={() => {
              setIsOpen(true);
            }}
            className="button-secondary min-h-11 px-4 text-body lg:min-h-11"
          >
            {t('verifyEmail.bannerAction')}
          </button>
        </aside>
      ) : null}
      {/* Aparte del aviso: al verificar, el aviso se va y el diálogo sigue con la buena noticia. */}
      {isOpen ? <VerifyEmailDialog onClose={close} onVerified={finish} /> : null}
    </>
  );
}
