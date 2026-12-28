import { type RefObject, useEffect, useLayoutEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { FormNotice } from '../../components/FormNotice.tsx';
import { countdownText } from '../../lib/retry-text.ts';
import { type Notice, noticeText } from './notice.ts';

export const NOTICE_ID = 'login-notice';

interface Props {
  notice: Notice;
  /** Segundos que faltan, si hay que esperar. */
  wait: number;
  /** Recibe el foco cuando el aviso se va. */
  submitRef: RefObject<HTMLButtonElement | null>;
}

/** Mensaje del envío. Recibe el foco, salvo que haya que volver a escribir. */
export function LoginNotice({ notice, wait, submitRef }: Props) {
  const { t } = useTranslation();
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (notice.kind !== 'invalid_credentials') container.current?.focus();
  }, [notice]);

  useLayoutEffect(() => {
    const box = container.current;
    const submit = submitRef.current;
    return () => {
      if (!box?.contains(document.activeElement)) return;
      // Terminó la espera. Un instante después, el botón ya no está desactivado.
      queueMicrotask(() => submit?.focus());
    };
  }, [submitRef]);

  return (
    <FormNotice ref={container} id={NOTICE_ID}>
      {notice.kind === 'rate_limited' ? (
        <>
          {/* El lector de pantalla dice la espera una vez; la cuenta solo se ve. */}
          <p className="sr-only">{countdownText(t, notice.wait.seconds)}</p>
          <p aria-hidden="true">{countdownText(t, wait)}</p>
        </>
      ) : (
        <p>{noticeText(notice, t)}</p>
      )}
    </FormNotice>
  );
}
