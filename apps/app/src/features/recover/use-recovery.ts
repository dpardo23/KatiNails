import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { currentLocale } from '../../i18n/index.ts';
import { setAccountNotice } from '../../lib/account-notice.ts';
import { BreachedPasswords } from '../../lib/breached-password.ts';
import { toCode } from '../../lib/code.ts';
import { rememberLoginEmail, takeLoginEmail } from '../../lib/login-email.ts';
import { startResendWait } from '../../lib/resend-wait.ts';
import { withReturnTo } from '../../lib/return-to.ts';
import { startAttempt } from '../../lib/sign-in-attempt.ts';
import { Submission } from '../../lib/submission.ts';
import type { TurnstileControl } from '../../lib/use-turnstile.ts';
import {
  EMPTY_FORM,
  type FieldName,
  findIssues,
  type KnownAnswers,
  type RecoverValues,
  type Step,
  STEP_FIELDS,
} from './form.ts';
import {
  forgetClosedSession,
  requestCode,
  sendPasswordReset,
  toPasswordReset,
} from './recover-api.ts';
import { type CodeProblem, type Problem, type Reply, replyOf } from './reply.ts';

type Command = 'request' | 'resend' | 'confirm';
export type Notice =
  | (Problem & { command: Command })
  /** Al perder la conexión se borraron las contraseñas. */
  | { kind: 'passwords_cleared' };

const createTools = () => ({
  breaches: new BreachedPasswords(),
  submission: new Submission(sendPasswordReset),
});

/** Recuperar la contraseña: lo escrito, el paso, los envíos y su resultado. */
export function useRecovery(returnTo: string | undefined, { takeToken }: TurnstileControl) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [tools] = useState(createTools);
  const isBusy = useRef(false);
  /** Lo escrito en este momento: después de una espera, `values` puede ser viejo. */
  const latest = useRef<RecoverValues>(EMPTY_FORM);
  const [values, setValues] = useState(latest.current);
  const [touched, setTouched] = useState<Partial<Record<FieldName, boolean>>>({});
  const [known, setKnown] = useState<KnownAnswers>({});
  const [codeProblem, setCodeProblem] = useState<CodeProblem>();
  const [view, setView] = useState<{ step: Step; entry?: 'forward' | 'back' }>({ step: 'email' });
  const [sending, setSending] = useState<Command>();
  const [notice, setNotice] = useState<Notice>();
  /** Campo que recibe el foco. Cada pedido es un objeto nuevo. */
  const [target, setTarget] = useState<{ field: FieldName } | undefined>({ field: 'email' });
  const { step } = view;
  const issues = findIssues(values, known);

  function change(patch: Partial<RecoverValues>) {
    latest.current = { ...latest.current, ...patch };
    setValues(latest.current);
  }

  // Tomar el correo lo borra: al salir se devuelve, para que siga escrito en "/login".
  useLayoutEffect(() => {
    latest.current = { ...latest.current, email: takeLoginEmail() ?? '' };
    setValues(latest.current);
    return () => {
      rememberLoginEmail(latest.current.email);
    };
  }, []);

  useEffect(() => {
    if (target) document.getElementById(target.field)?.focus();
  }, [target]);

  // Sin conexión, el teléfono puede quedar abierto en cualquier lado: las contraseñas no se guardan.
  useEffect(() => {
    const clear = () => {
      const { password, confirmPassword } = latest.current;
      if (password === '' && confirmPassword === '') return;
      latest.current = { ...latest.current, password: '', confirmPassword: '' };
      setValues(latest.current);
      setTouched((current) => ({ ...current, password: false, confirmPassword: false }));
      tools.breaches.forget();
      setKnown({});
      setNotice({ kind: 'passwords_cleared' });
    };
    addEventListener('offline', clear);
    return () => {
      removeEventListener('offline', clear);
    };
  }, [tools]);

  function goTo(next: Step) {
    if (next === step) return;
    setView({ step: next, entry: next === 'code' ? 'forward' : 'back' });
  }

  function clearCode(problem?: CodeProblem) {
    change({ code: '' });
    setTouched((current) => ({ ...current, code: false }));
    setCodeProblem(problem);
  }

  function write(name: FieldName, text: string) {
    const value = name === 'code' ? toCode(text) : text;
    if (value === latest.current[name]) return;
    change({ [name]: value });
    if (name === 'code') setCodeProblem(undefined);
    if (name === 'password' && notice?.kind === 'passwords_cleared') setNotice(undefined);
  }

  /** Al salir del campo. Pasar por uno vacío no es un error: lo que falta se pide al enviar. */
  function leave(name: FieldName) {
    if (values[name] === '') return;
    setTouched((current) => ({ ...current, [name]: true }));
    if (name === 'password' && !issues.password) void checkBreach(values.password);
  }

  /** Devuelve `true` si la contraseña está filtrada. Queda marcada mientras no cambie. */
  async function checkBreach(password: string): Promise<boolean> {
    const isBreached = (await tools.breaches.check(password)) === 'breached';
    if (isBreached) setKnown((current) => ({ ...current, breached: password }));
    return isBreached;
  }

  async function request(): Promise<Reply> {
    const token = await takeToken();
    return replyOf(
      token === null ? { kind: 'no_token' } : await requestCode(latest.current.email, token),
    );
  }

  async function confirm(form: RecoverValues): Promise<Reply> {
    if (await checkBreach(form.password)) return { kind: 'password_rejected' };
    const outcome = await tools.submission.submit({
      compose: (turnstileToken) => toPasswordReset(form, turnstileToken),
      locale: currentLocale(),
      nextToken: takeToken,
    });
    const reply = replyOf(outcome);
    if (reply.kind === 'password_rejected') {
      setKnown((current) => ({ ...current, rejected: form.password }));
    }
    return reply;
  }

  /**
   * La contraseña cambió: a "/login", que recibe el correo y muestra el aviso. Si mientras esperaba
   * entró o creó una cuenta, esa sesión y su aviso no se tocan.
   */
  async function finish(isLatest: () => boolean, pathname: string) {
    if (!isLatest()) return;
    // Antes del aviso: al cerrarla se borra lo consultado.
    forgetClosedSession();
    await setAccountNotice(queryClient, { kind: 'password_changed' });
    // Si se fue a otra pantalla, se queda ahí.
    if (isLatest() && router.latestLocation.pathname === pathname) {
      router.history.replace(withReturnTo('/login', returnTo));
    }
  }

  function apply(command: Command, reply: Reply) {
    switch (reply.kind) {
      case 'done':
        clearCode();
        startResendWait(undefined, 'recovery');
        goTo('code');
        setTarget({ field: 'code' });
        return;
      case 'too_soon':
        // Hay un código de hace menos de un minuto, que todavía sirve.
        startResendWait(reply.seconds, 'recovery');
        goTo('code');
        setTarget({ field: 'code' });
        return;
      case 'code_invalid':
      case 'code_unusable':
        clearCode(reply);
        setTarget({ field: 'code' });
        return;
      case 'password_rejected':
        setTarget({ field: 'password' });
        return;
      case 'unreachable':
        // La conexión se cortó durante el envío: el aviso que falta es el de las contraseñas.
        if (command === 'confirm' && latest.current.password === '') {
          setNotice({ kind: 'passwords_cleared' });
          return;
        }
    }
    setNotice({ ...reply, command });
  }

  async function run(command: Command) {
    if (isBusy.current || !navigator.onLine) return;
    isBusy.current = true;
    setSending(command);
    setNotice(undefined);
    setTarget(undefined);
    const { pathname } = router.latestLocation;
    const isLatest = command === 'confirm' ? startAttempt() : undefined;
    const reply = isLatest ? await confirm(latest.current) : await request();
    if (isLatest && reply.kind === 'done') {
      // El botón sigue desactivado mientras aparece la pantalla siguiente.
      await finish(isLatest, pathname);
      return;
    }
    isBusy.current = false;
    setSending(undefined);
    apply(command, reply);
  }

  function submit() {
    if (isBusy.current) return;
    const fields = STEP_FIELDS[step];
    setTouched((current) => ({
      ...current,
      ...Object.fromEntries(fields.map((name) => [name, true])),
    }));
    const field = fields.find((name) => issues[name]);
    if (field) setTarget({ field });
    else void run(step === 'email' ? 'request' : 'confirm');
  }

  function editEmail() {
    clearCode();
    // Ese rechazo depende de los datos de la cuenta. Una contraseña filtrada lo está para cualquiera.
    setKnown((current) => ({ ...current, rejected: undefined }));
    setNotice(undefined);
    goTo('email');
    setTarget({ field: 'email' });
  }

  return {
    ...view,
    values,
    issues,
    /** Lo que se muestra: un campo sin tocar todavía no tiene error. */
    isShown: (name: FieldName) => touched[name] === true && issues[name] !== undefined,
    codeProblem,
    sending,
    notice,
    write,
    leave,
    submit,
    resend: () => void run('resend'),
    editEmail,
  };
}

export type Recovery = ReturnType<typeof useRecovery>;
