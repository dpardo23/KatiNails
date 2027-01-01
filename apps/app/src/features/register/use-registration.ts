import type { ApiError } from '@katinails/contracts';
import { canonicalEmail, type Locale } from '@katinails/domain';
import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useRef, useState } from 'react';
import { type FieldErrors, useForm } from 'react-hook-form';
import { currentLocale, localePreference } from '../../i18n/index.ts';
import { setAccountNotice } from '../../lib/account-notice.ts';
import { isInstalledApp } from '../../lib/installed-app.ts';
import { signedInRoute } from '../../lib/home-route.ts';
import { startResendWait } from '../../lib/resend-wait.ts';
import { withReturnTo } from '../../lib/return-to.ts';
import { startAttempt } from '../../lib/sign-in-attempt.ts';
import { Submission } from '../../lib/submission.ts';
import type { TurnstileControl } from '../../lib/use-turnstile.ts';
import { BreachedPasswords } from '../../lib/breached-password.ts';
import { emptyForm, type FieldName, isFieldName, toRegistration } from './form-values.ts';
import type { RegisterFormValues } from './form-values.ts';
import { type Notice, noticeOf } from './notice.ts';
import { type SendOutcome, sendRegistration } from './registration-api.ts';
import {
  createResolver,
  findIssues,
  issuesIn,
  type KnownAnswers,
  toFieldError,
} from './resolver.ts';
import { fieldsOf, LAST_STEP, nextPending, problemIn, type Step, stepOf, STEPS } from './steps.ts';
import { useSteps } from './use-steps.ts';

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
  const queryClient = useQueryClient();
  const router = useRouter();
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
  const [notice, setNotice] = useState<{ step: Step; content: Notice }>();
  const [isChecking, setIsChecking] = useState(false);
  const steps = useSteps(form);
  const { step, goTo } = steps;

  /** El mensaje se ve solo en su pregunta: en otra pediría algo que ahí no se puede hacer. */
  function notify(content: Notice, at: Step = LAST_STEP) {
    setNotice({ step: at, content });
  }

  /** Quita el mensaje de la pregunta a la vista. */
  function clearNotice() {
    setNotice((current) => (current?.step === step ? undefined : current));
  }

  /** Lleva a la pregunta del primer dato con problema. */
  function showField(names: readonly FieldName[]) {
    const target = stepOf(names);
    if (!target) return;
    if (target !== steps.currentStep()) goTo(target);
    else {
      const field = fieldsOf(target).find((name) => names.includes(name));
      if (field) steps.focusField(field);
    }
  }

  function showRejectedFields(names: readonly FieldName[], values: RegisterFormValues) {
    // La edad y la aceptación no se recuerdan: volver a elegir lo mismo tiene que servir.
    const written = names.filter((name) => stepOf([name]) !== LAST_STEP);
    tools.known.rejected = Object.fromEntries(written.map((name) => [name, values[name]]));
    for (const name of names) {
      form.setError(name, toFieldError({ problem: 'field_rejected', details: [] }));
    }
    showField(names);
  }

  function fail(next: Notice) {
    form.resetField('password');
    tools.breaches.forget();
    notify(next, 'password');
    // El foco se queda en el mensaje, que dice por qué se volvió.
    goTo('password', { keepFocus: true });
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
    const names = (error.fields ?? []).filter(isFieldName);
    notify(next, stepOf(names));
    showRejectedFields(names, values);
  }

  async function finish(
    { response, requestId }: Extract<SendOutcome, { kind: 'created' }>,
    keepSession: boolean,
    locale: Locale,
    isLatest: () => boolean,
  ) {
    const { session, accountId, email } = response;
    const { openSession } = await import('../../lib/session.ts');
    const result = await openSession(session, keepSession, isLatest);
    if (result === 'superseded') {
      // La misma llave devolvería esa sesión, que ya se cerró.
      tools.submission.forget();
      return;
    }
    if (result === 'failed' || result === 'unreachable') {
      notify({ kind: 'session_failed' });
      return;
    }
    const isOpened = result === 'opened';
    if (isOpened) void localePreference.startAccount(locale, currentLocale());
    // El registro ya envió el primer código.
    startResendWait();
    await setAccountNotice(
      queryClient,
      isOpened
        ? { kind: 'unverified_email', email }
        : { kind: 'role_missing', code: requestId ?? accountId },
    );
    // Si se fue a otra pantalla mientras esperaba, se queda ahí. Sin sesión, va al inicio.
    if (!steps.isOpen()) return;
    steps.leaveTo(isOpened ? withReturnTo('/verify-email', returnTo) : '/');
  }

  async function send(values: RegisterFormValues) {
    const isLatest = startAttempt();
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
      compose: (turnstileToken, sentLocale) =>
        JSON.stringify(toRegistration(values, { locale: sentLocale, turnstileToken })),
      locale,
      nextToken: turnstile.takeToken,
    });
    // Una sesión que llega tarde pasa: hay que cerrarla.
    if (!isLatest() && outcome.kind !== 'created') return;
    switch (outcome.kind) {
      case 'created':
        await finish(outcome, values.keepSession, tools.submission.sentLocale ?? locale, isLatest);
        break;
      case 'rejected':
        await reject(outcome.error, values);
        break;
      case 'unreadable':
        fail({ kind: 'failed' });
        break;
      case 'no_token':
        notify({ kind: 'captcha_unavailable' });
        break;
      case 'unreachable':
        notify({ kind: 'unreachable' });
    }
  }

  function showProblems(errors: FieldErrors<RegisterFormValues>) {
    showField(Object.keys(issuesIn(errors)).filter(isFieldName));
  }

  async function submitOnce(values: RegisterFormValues) {
    if (isBusy.current) return;
    isBusy.current = true;
    setIsSending(true);
    try {
      await send(values);
    } catch {
      // No cargó el código de la sesión: todavía no se envió nada.
      notify({ kind: 'unreachable' });
    } finally {
      isBusy.current = false;
      setIsSending(false);
    }
  }

  function submit() {
    if (isBusy.current) return;
    setNotice(undefined);
    void form.handleSubmit(submitOnce, showProblems)();
  }

  /** Revisa la pregunta a la vista y pasa a la siguiente que falte responder. */
  async function next() {
    if (step === LAST_STEP) {
      submit();
      return;
    }
    const fields = fieldsOf(step);
    if (steps.isJustShown() && fields.every((name) => form.getValues(name) === '')) return;
    clearNotice();
    // Desde aquí el error se quita apenas se corrige, sin salir del campo.
    for (const name of fields) form.setValue(name, form.getValues(name), { shouldTouch: true });
    if (step === 'password' && !findIssues(form.getValues()).password) {
      const password = form.getValues('password');
      setIsChecking(true);
      await tools.breaches.check(password);
      setIsChecking(false);
      // Mientras esperaba, la persona volvió atrás o siguió escribiendo: no se avanza sin ella.
      if (steps.currentStep() !== step || form.getValues('password') !== password) return;
    }
    await form.trigger(fields);
    const issues = findIssues(form.getValues(), tools.known);
    const problem = problemIn(step, issues);
    if (problem) steps.focusField(problem);
    else goTo(nextPending(issues, step));
  }

  function back() {
    const previous = STEPS[STEPS.indexOf(step) - 1];
    if (previous) goTo(previous);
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

  /** Entró con Google: sigue como en "/login". Si se fue, quizá falta su primer paso. */
  function leaveSignedIn() {
    if (steps.isOpen()) steps.leaveTo(signedInRoute(returnTo));
    else void router.invalidate();
  }

  return {
    form,
    step,
    entry: steps.entry,
    next,
    back,
    leaveSignedIn,
    clearNotice,
    isSending,
    isChecking,
    notice: notice?.step === step ? notice.content : undefined,
    checkBreach,
  };
}
