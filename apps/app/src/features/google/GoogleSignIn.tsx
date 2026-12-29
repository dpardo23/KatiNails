import { Capacitor } from '@capacitor/core';
import { useEffect, useLayoutEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertIcon, SpinnerIcon } from '../../components/icons.tsx';
import { onGoogleCredential } from '../../lib/google-identity.ts';
import { LoginNotice } from '../login/LoginNotice.tsx';
import { useGoogleButton } from './use-google-button.ts';
import type { useGoogleSignIn } from './use-google-sign-in.ts';

interface Props {
  google: ReturnType<typeof useGoogleSignIn>;
  /** Hay otro envío en curso. */
  isLocked: boolean;
}

function GoogleButton({ google, isLocked }: Props) {
  const { t, i18n } = useTranslation();
  const { receive, isSending, wait, notice } = google;
  const button = useGoogleButton(i18n.language);
  const { slotRef, canvasRef, scale, isReady, isUnavailable, isOnline } = button;
  const isBlocked = isLocked || isSending || wait > 0 || !isOnline;

  // En cada dibujo: quien atiende siempre ve lo último de la pantalla.
  useEffect(() => onGoogleCredential((credential) => void receive(credential)));

  // `inert` no le quita el foco al marco de Google: con Enter seguiría abriendo la ventana.
  useLayoutEffect(() => {
    const focused = document.activeElement;
    if (isBlocked && focused instanceof HTMLElement && slotRef.current?.contains(focused)) {
      focused.blur();
    }
  }, [isBlocked, slotRef]);

  return (
    <div className="@container pt-1 pb-2">
      {/* El botón y el aviso de que no cargó comparten el lugar: ninguno mueve la pantalla. */}
      <div className="grid *:[grid-area:1/1]">
        <div className={isUnavailable ? 'invisible' : ''}>
          <p className="flex items-center gap-3 text-hint text-muted before:h-px before:flex-1 before:bg-line-soft after:h-px after:flex-1 after:bg-line-soft">
            {t('google.or')}
          </p>
          <div className="relative mt-4">
            <div
              ref={slotRef}
              tabIndex={-1}
              inert={isBlocked}
              data-testid="google"
              className="google-slot"
            >
              <div
                ref={canvasRef}
                style={{ scale }}
                className={`google-canvas ${isReady ? '' : 'invisible'} ${isBlocked ? 'opacity-50' : ''}`}
              />
              {isReady ? null : <div className="google-cover border-line-soft" />}
            </div>
            <div role="status">
              {isSending ? (
                <p className="google-cover flex items-center justify-center gap-2 border-line text-action font-semibold text-muted">
                  <SpinnerIcon className="size-5 motion-safe:animate-spin" />
                  {t('login.submitting')}
                </p>
              ) : null}
            </div>
          </div>
        </div>
        <div role="status" className="self-center">
          {isUnavailable ? (
            <p className="notice enter flex gap-2 border-line-soft bg-card">
              <AlertIcon className="icon-line text-muted" />
              <span className="min-w-0 text-pretty">{t('google.unavailable')}</span>
            </p>
          ) : null}
        </div>
      </div>
      {notice ? (
        <div className="mt-3">
          <LoginNotice id="google-notice" notice={notice} wait={wait} submitRef={slotRef} />
        </div>
      ) : null}
    </div>
  );
}

/** Separador, botón oficial de Google y sus avisos. En el APK no: es solo del personal. */
export function GoogleSignIn(props: Props) {
  return Capacitor.isNativePlatform() ? null : <GoogleButton {...props} />;
}
