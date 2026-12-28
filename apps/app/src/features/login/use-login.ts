import { signInResponseSchema, type SignInResponse } from '@katinails/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useLayoutEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { currentLocale, localePreference } from '../../i18n/index.ts';
import { type AccountNotice, setAccountNotice } from '../../lib/account-notice.ts';
import { type CommandOutcome, sendCommand } from '../../lib/api.ts';
import { atMost } from '../../lib/at-most.ts';
import { signedInRoute } from '../../lib/home-route.ts';
import { isInstalledApp } from '../../lib/installed-app.ts';
import { takeLoginEmail } from '../../lib/login-email.ts';
import { roleOf } from '../../lib/session-role.ts';
import { startAttempt } from '../../lib/sign-in-attempt.ts';
import { Submission } from '../../lib/submission.ts';
import { useSecondsLeft } from '../../lib/use-seconds-left.ts';
import type { TurnstileControl } from '../../lib/use-turnstile.ts';
import { type LoginFormValues, resolver, toSignIn } from './form.ts';
import { type Notice, noticeOf } from './notice.ts';
import { secondsLeft } from './wait.ts';

/** Lo más que se espera el idioma de la cuenta antes de cambiar de pantalla (ms). */
const LOCALE_LIMIT = 1500;

const sendSignIn = (body: string, key: string) =>
  sendCommand({ path: '/sessions', body, key, schema: signInResponseSchema });

/** El personal no reserva ni compra: no tiene que verificar su correo. */
const accountNoticeOf = ({
  session,
  email,
  emailVerified,
}: SignInResponse): AccountNotice | null =>
  roleOf(session.access_token) === 'client' && !emailVerified
    ? { kind: 'unverified_email', email }
    : null;

/** Formulario de inicio de sesión: estado, envío y a dónde va la persona al entrar. */
export function useLogin(returnTo: string | undefined, turnstile: TurnstileControl) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [submission] = useState(() => new Submission(sendSignIn));
  const [defaultValues] = useState(() => ({
    email: '',
    password: '',
    keepSession: isInstalledApp(),
  }));
  const form = useForm<LoginFormValues>({ defaultValues, resolver });
  const { setValue } = form;
  const isBusy = useRef(false);
  const [isSending, setIsSending] = useState(false);
  const [notice, setNotice] = useState<Notice>();
  const wait = useSecondsLeft(() =>
    notice?.kind === 'rate_limited' ? secondsLeft(notice.wait) : 0,
  );

  // Tomarlo lo borra: aquí y no al dibujar, porque React puede dibujar dos veces.
  useLayoutEffect(() => {
    const email = takeLoginEmail();
    if (email) setValue('email', email);
  }, [setValue]);

  /** Devuelve `true` si ya va a otra pantalla. */
  async function finish(
    { response, requestId }: Extract<CommandOutcome<SignInResponse>, { kind: 'done' }>,
    keepSession: boolean,
    isLatest: () => boolean,
    isOpen: () => boolean,
  ): Promise<boolean> {
    const { openSession } = await import('../../lib/session.ts');
    const result = await openSession(response.session, keepSession, isLatest);
    if (result === 'superseded') return false;
    if (result === 'unreachable') {
      setNotice({ kind: result });
      return false;
    }
    if (result === 'failed') {
      setNotice({ kind: 'failed', ...(requestId !== null && { requestId }) });
      return false;
    }
    if (result === 'opened') await atMost(LOCALE_LIMIT, localePreference.openAccount());
    if (!isLatest()) return false;
    await setAccountNotice(
      queryClient,
      result === 'opened'
        ? accountNoticeOf(response)
        : { kind: 'role_missing', code: requestId ?? response.accountId },
    );
    // Si se fue a otra pantalla mientras esperaba, se queda ahí. Sin sesión, va al inicio.
    if (isLatest() && isOpen()) router.history.replace(signedInRoute(returnTo));
    return true;
  }

  /** Devuelve `true` si entró. */
  async function send(values: LoginFormValues): Promise<boolean> {
    const isLatest = startAttempt();
    const { pathname } = router.latestLocation;
    // El cliente de la sesión se trae antes: si no carga, no se envía nada.
    await import('../../lib/session.ts');
    const outcome = await submission.submit({
      compose: (turnstileToken) => JSON.stringify(toSignIn(values, turnstileToken)),
      locale: currentLocale(),
      nextToken: turnstile.takeToken,
    });
    if (!isLatest()) return false;
    switch (outcome.kind) {
      case 'done':
        return finish(
          outcome,
          values.keepSession,
          isLatest,
          () => router.latestLocation.pathname === pathname,
        );
      case 'rejected':
        if (outcome.error.error === 'invalid_credentials') form.resetField('password');
        setNotice(noticeOf(outcome.error));
        break;
      case 'unreadable':
        setNotice({ kind: 'failed' });
        break;
      case 'no_token':
        setNotice({ kind: 'captcha_unavailable' });
        break;
      case 'unreachable':
        setNotice({ kind: 'unreachable' });
    }
    return false;
  }

  async function submitOnce(values: LoginFormValues) {
    if (isBusy.current) return;
    isBusy.current = true;
    setIsSending(true);
    let hasEntered = false;
    try {
      hasEntered = await send(values);
    } catch {
      // No cargó el código de la sesión: todavía no se envió nada.
      setNotice({ kind: 'unreachable' });
    }
    // Al entrar, el botón sigue desactivado mientras se baja la pantalla siguiente.
    if (hasEntered) return;
    isBusy.current = false;
    setIsSending(false);
  }

  function submit() {
    if (isBusy.current || wait > 0) return;
    // Antes de revisar los campos: su error reemplaza al aviso.
    setNotice(undefined);
    void form.handleSubmit(submitOnce)();
  }

  return {
    form,
    submit,
    isSending,
    /** Segundos que faltan para volver a intentar. */
    wait,
    /** El aviso de la espera se va cuando termina. */
    notice: notice?.kind === 'rate_limited' && wait === 0 ? undefined : notice,
  };
}
