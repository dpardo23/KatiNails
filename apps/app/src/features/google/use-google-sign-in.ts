import { googleSignInResponseSchema, type GoogleSignIn } from '@katinails/contracts';
import { useRef, useState } from 'react';
import { currentLocale } from '../../i18n/index.ts';
import { sendCommand } from '../../lib/api.ts';
import type { GoogleCredential } from '../../lib/google-identity.ts';
import { namesFromGoogle } from '../../lib/onboarding.ts';
import { startAttempt } from '../../lib/sign-in-attempt.ts';
import { Submission } from '../../lib/submission.ts';
import { useEnterAccount } from '../../lib/use-enter-account.ts';
import { useSecondsLeft } from '../../lib/use-seconds-left.ts';
import { googleNoticeOf, type Notice } from '../login/notice.ts';
import { secondsLeft } from '../login/wait.ts';

const sendGoogleSignIn = (body: string, key: string) =>
  sendCommand({ path: '/sessions/google', body, key, schema: googleSignInResponseSchema });

interface Options {
  keepSession: () => boolean;
  /** Hay otro envío en curso: lo que llegue de Google no cuenta. */
  isLocked: boolean;
  onStart?: () => void;
  onEntered: () => void;
}

/** Inicio de sesión con lo que entrega Google: estado y envío. */
export function useGoogleSignIn({ keepSession, isLocked, onStart, onEntered }: Options) {
  const enterAccount = useEnterAccount();
  const [submission] = useState(() => new Submission(sendGoogleSignIn));
  const isBusy = useRef(false);
  const [isSending, setIsSending] = useState(false);
  const [notice, setNotice] = useState<Notice>();
  const wait = useSecondsLeft(() =>
    notice?.kind === 'rate_limited' ? secondsLeft(notice.wait) : 0,
  );

  /** Devuelve `true` si entró. */
  async function send(credential: GoogleCredential): Promise<boolean> {
    const isLatest = startAttempt();
    const body: GoogleSignIn = { ...credential, keepSession: keepSession() };
    // El cliente de la sesión se trae antes: si no carga, no se envía nada.
    await import('../../lib/session.ts');
    const outcome = await submission.submit({
      compose: () => JSON.stringify(body),
      locale: currentLocale(),
      // Aquí no hay Turnstile.
      nextToken: () => Promise.resolve(''),
    });
    // Una sesión que llega tarde pasa: hay que cerrarla.
    if (!isLatest() && outcome.kind !== 'done') return false;
    if (outcome.kind === 'rejected') {
      setNotice(googleNoticeOf(outcome.error));
      return false;
    }
    if (outcome.kind !== 'done') {
      setNotice({ kind: outcome.kind === 'unreachable' ? 'unreachable' : 'google_failed' });
      return false;
    }
    const { response, requestId } = outcome;
    const result = await enterAccount({
      session: response.session,
      keepSession: body.keepSession,
      isLatest,
      notice: response.needsOnboarding ? { kind: 'profile_missing' } : null,
      onboarding: response.needsOnboarding
        ? { ...namesFromGoogle(credential.idToken), isRestarted: response.accountClaimed }
        : undefined,
      code: requestId ?? response.accountId,
      onEntered,
    });
    if (result === 'superseded') submission.forget();
    if (result === 'unreachable') setNotice({ kind: result });
    if (result === 'failed') {
      setNotice({ kind: 'google_failed', ...(requestId !== null && { requestId }) });
    }
    return result === 'entered';
  }

  async function receive(credential: GoogleCredential) {
    if (isBusy.current || isLocked) return;
    isBusy.current = true;
    setIsSending(true);
    setNotice(undefined);
    onStart?.();
    let hasEntered = false;
    try {
      hasEntered = await send(credential);
    } catch {
      // No cargó el código de la sesión: todavía no se envió nada.
      setNotice({ kind: 'unreachable' });
    }
    // Al entrar, sigue ocupado mientras se baja la pantalla siguiente.
    if (hasEntered) return;
    isBusy.current = false;
    setIsSending(false);
  }

  return {
    receive,
    isSending,
    /** Segundos que faltan para volver a intentar. */
    wait,
    /** El aviso de la espera se va cuando termina. */
    notice: notice?.kind === 'rate_limited' && wait === 0 ? undefined : notice,
    /** Quita el aviso, salvo una espera: sigue contando aunque se envíe por otro lado. */
    clearNotice: () => {
      setNotice((current) => (current?.kind === 'rate_limited' ? current : undefined));
    },
  };
}
