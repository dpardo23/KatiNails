import { useEffect, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { LockIcon } from '../../components/icons.tsx';
import { OfflineBanner } from '../../components/OfflineBanner.tsx';
import { watchSignInElsewhere } from '../../lib/expired-session.ts';
import { fitAboveKeyboard } from './fit-above-keyboard.ts';
import { LoginForm } from './LoginForm.tsx';

const TITLE_ID = 'session-expired-title';
const BODY_ID = 'session-expired-body';

export interface SessionExpiredDialogProps {
  onEntered: () => void;
  /** Se cerró sin entrar. */
  onLeft: () => void;
}

/** Pide entrar de nuevo sobre la pantalla actual, que sigue debajo tal como estaba. */
export function SessionExpiredDialog({ onEntered, onLeft }: SessionExpiredDialogProps) {
  const { t } = useTranslation();
  const dialog = useRef<HTMLDialogElement>(null);
  const heading = useRef<HTMLHeadingElement>(null);
  const hasEntered = useRef(false);
  const title = t('session.expiredTitle');

  useLayoutEffect(() => {
    if (!dialog.current?.open) dialog.current?.showModal();
    // En el título y no en el campo: el teclado del teléfono taparía la explicación.
    heading.current?.focus();
  }, []);

  useEffect(() => fitAboveKeyboard(dialog.current), []);

  // Al cerrarse ya hay una sesión: sigue como si hubiera entrado aquí.
  useEffect(() => watchSignInElsewhere(() => dialog.current?.close()), []);

  return (
    <dialog
      ref={dialog}
      aria-labelledby={TITLE_ID}
      aria-describedby={BODY_ID}
      onClose={() => {
        if (hasEntered.current) onEntered();
        else onLeft();
      }}
      className="sheet"
    >
      {/* El de la página queda debajo del diálogo. */}
      <OfflineBanner />
      <LoginForm
        title={title}
        header={
          <div className="mb-4">
            <span className="pop flex size-12 items-center justify-center rounded-full bg-selected text-brand">
              <LockIcon className="size-6" />
            </span>
            <h2
              ref={heading}
              id={TITLE_ID}
              tabIndex={-1}
              className="mt-3 text-title font-semibold tracking-title text-balance outline-none"
            >
              {title}
            </h2>
            <p id={BODY_ID} className="mt-1 text-pretty text-muted">
              {t('session.expiredBody')}
            </p>
          </div>
        }
        submitText={t('session.expiredAction')}
        onEntered={() => {
          hasEntered.current = true;
          // Cerrarlo antes de quitarlo devuelve el foco a donde estaba.
          dialog.current?.close();
        }}
      >
        <div className="mt-1 -mb-3 flex justify-center">
          <button type="button" onClick={() => dialog.current?.close()} className="link">
            {t('verifyEmail.later')}
          </button>
        </div>
      </LoginForm>
    </dialog>
  );
}
