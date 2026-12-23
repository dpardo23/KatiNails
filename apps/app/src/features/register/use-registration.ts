import type { ApiError, RegistrationResponse } from '@katinails/contracts';
import { canonicalEmail } from '@katinails/domain';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { type FieldErrors, useForm } from 'react-hook-form';
import { currentLocale } from '../../i18n/index.ts';
import { unverifiedEmailQuery } from '../../lib/email-verification.ts';
import { isInstalledApp } from '../../lib/installed-app.ts';
import { BreachedPasswords } from './breached-password.ts';
import { emptyForm, isFieldName, toRegistration } from './form-values.ts';
import type { RegisterFormValues } from './form-values.ts';
import type { FieldIssue } from './messages.ts';
import { type Notice, noticeOf } from './notice.ts';
import { sendRegistration } from './registration-api.ts';
import {
  createResolver,
  type FieldIssues,
  issuesIn,
  type KnownAnswers,
  toFieldError,
} from './resolver.ts';
import { Submission } from './submission.ts';
import type { TurnstileControl } from './use-turnstile.ts';

function createTools() {
  const breaches = new BreachedPasswords();
  const known: KnownAnswers = { isBreached: breaches.isBreached };
  return {
    breaches,
    known,
    resolver: createResolver(known),
    submission: new Submission(sendRegistration),
  };
}

/** Formulario de registro: estado, envío y a dónde va la persona al terminar. */
export function useRegistration(returnTo: string | undefined, turnstile: TurnstileControl) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [tools] = useState(createTools);
  const [defaultValues] = useState(() => emptyForm(isInstalledApp()));
  const form = useForm<RegisterFormValues>({
    defaultValues,
    resolver: tools.resolver,
    mode: 'onTouched',
    shouldFocusError: false,
  });
  const isBusy = useRef(false);
  const [isSending, setIsSending] = useState(false);
  const [notice, setNotice] = useState<Notice>();
  const [summary, setSummary] = useState<FieldIssues>();

  function showRejectedFields(fields: readonly string[]) {
    const names = fields.filter(isFieldName);
    const issue: FieldIssue = { problem: 'field_rejected', details: [] };
    for (const name of names) form.setError(name, toFieldError(issue));
    if (names.length > 0) setSummary(Object.fromEntries(names.map((name) => [name, issue])));
  }

  function fail(next: Notice) {
    form.resetField('password');
    tools.breaches.forget();
    setNotice(next);
  }

  async function reject(error: ApiError, values: RegisterFormValues) {
    if (error.error === 'email_taken') {
      // Sigue marcado hasta que la persona lo cambia.
      tools.known.takenEmail = canonicalEmail(values.email);
      await form.handleSubmit(() => undefined, showProblems)();
      return;
    }
    const next = noticeOf(error);
    if (next.kind === 'failed') {
      fail(next);
      return;
    }
    setNotice(next);
    showRejectedFields(error.fields ?? []);
  }

  async function finish({ session, email }: RegistrationResponse, keepSession: boolean) {
    const { openSession } = await import('../../lib/session.ts');
    if (!(await openSession(session, keepSession))) {
      setNotice({ kind: 'session_failed' });
      return;
    }
    queryClient.setQueryData(unverifiedEmailQuery.queryKey, email);
    // Si se fue a otra pantalla mientras esperaba, se queda ahí.
    if (router.state.location.pathname === '/register') router.history.replace(returnTo ?? '/');
  }

  async function send(values: RegisterFormValues) {
    // El cliente de la sesión se trae antes de crear la cuenta: si no carga, no se envía nada.
    const [breach] = await Promise.all([
      tools.breaches.check(values.password),
      import('../../lib/session.ts'),
    ]);
    if (breach === 'breached') {
      await form.handleSubmit(() => undefined, showProblems)();
      return;
    }
    const locale = currentLocale();
    const outcome = await tools.submission.submit({
      compose: (turnstileToken) =>
        JSON.stringify(toRegistration(values, { locale, turnstileToken })),
      nextToken: turnstile.takeToken,
    });
    switch (outcome.kind) {
      case 'created':
        await finish(outcome.response, values.keepSession);
        break;
      case 'rejected':
        await reject(outcome.error, values);
        break;
      case 'unreadable':
        fail({ kind: 'failed' });
        break;
      case 'no_token':
        setNotice({ kind: 'captcha_unavailable' });
        break;
      case 'unreachable':
        setNotice({ kind: 'unreachable' });
    }
  }

  function showProblems(errors: FieldErrors<RegisterFormValues>) {
    setSummary(issuesIn(errors));
  }

  async function submitOnce(values: RegisterFormValues) {
    if (isBusy.current) return;
    isBusy.current = true;
    setIsSending(true);
    try {
      await send(values);
    } catch {
      // No cargó el código de la sesión: todavía no se envió nada.
      setNotice({ kind: 'unreachable' });
    } finally {
      isBusy.current = false;
      setIsSending(false);
    }
  }

  function submit() {
    if (isBusy.current) return;
    setNotice(undefined);
    setSummary(undefined);
    void form.handleSubmit(submitOnce, showProblems)();
  }

  /** Al salir del campo. Una respuesta que llega tarde no marca otra contraseña. */
  async function checkBreach() {
    const password = form.getValues('password');
    if (form.getFieldState('password').invalid || password === '') return;
    const result = await tools.breaches.check(password);
    if (result === 'breached' && form.getValues('password') === password) {
      await form.trigger('password');
    }
  }

  return { form, submit, isSending, notice, summary, checkBreach };
}
