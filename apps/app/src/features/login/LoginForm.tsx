import { type ReactNode, type RefObject, useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChoiceRow } from '../../components/ChoiceRow.tsx';
import { EmailLink } from '../../components/EmailLink.tsx';
import { ErrorReveal } from '../../components/ErrorReveal.tsx';
import { LockIcon, MailIcon, SpinnerIcon } from '../../components/icons.tsx';
import { PasswordEye } from '../../components/PasswordEye.tsx';
import { TextField } from '../../components/TextField.tsx';
import { TurnstileBox } from '../../components/TurnstileBox.tsx';
import { withReturnTo } from '../../lib/return-to.ts';
import { useOnline } from '../../lib/use-online.ts';
import { useTurnstile } from '../../lib/use-turnstile.ts';
import { GoogleSignIn } from '../google/GoogleSignIn.tsx';
import { useGoogleSignIn } from '../google/use-google-sign-in.ts';
import { holdMessage } from './fit-above-keyboard.ts';
import type { FieldMessage } from './form.ts';
import { LoginNotice } from './LoginNotice.tsx';
import { useLogin } from './use-login.ts';

interface SubmitButtonProps {
  ref: RefObject<HTMLButtonElement | null>;
  isSending: boolean;
  /** Está entrando con Google. */
  isLocked: boolean;
  /** Segundos que faltan para volver a intentar. */
  wait: number;
  text: string;
}

interface Props {
  title: string;
  /** Título y lo que lo acompaña. */
  header: ReactNode;
  /**
   * En la pantalla: ocupa el lugar reservado bajo el título, donde salen los avisos de un renglón.
   * En el diálogo no hay: todos los avisos van junto al botón, y sus campos llevan otros ids.
   */
  banner?: ReactNode;
  /** Página de origen, para el enlace a "/recover". */
  returnTo?: string | undefined;
  submitText: string;
  /** Empieza un envío, con el correo o con Google. */
  onStart?: () => void;
  onEntered: () => void;
  /** Debajo del botón. */
  children: ReactNode;
}

function SubmitButton({ ref, isSending, isLocked, wait, text }: SubmitButtonProps) {
  const { t } = useTranslation();
  const isOnline = useOnline();
  return (
    <button
      ref={ref}
      type="submit"
      disabled={isSending || isLocked || wait > 0 || !isOnline}
      className="button-primary"
    >
      {isSending ? <SpinnerIcon className="size-5 motion-safe:animate-spin" /> : null}
      {isSending ? t('login.submitting') : text}
    </button>
  );
}

/** Inicio de sesión: el mismo en "/login" y en el diálogo de sesión vencida. */
export function LoginForm({
  title,
  header,
  banner,
  returnTo,
  submitText,
  onStart,
  onEntered,
  children,
}: Props) {
  const { t, i18n } = useTranslation();
  const turnstile = useTurnstile(i18n.language, 'login');
  const { form, submit, clearNotice, isSending, wait, notice } = useLogin(turnstile, onEntered);
  const { register, getValues, setFocus, formState } = form;
  const google = useGoogleSignIn({
    keepSession: () => getValues('keepSession'),
    isLocked: isSending,
    onStart: () => {
      onStart?.();
      clearNotice();
    },
    onEntered,
  });
  const isBusy = isSending || google.isSending;
  const [isVisible, setIsVisible] = useState(false);
  const submitRef = useRef<HTMLButtonElement>(null);
  const isPage = banner !== undefined;
  const idOf = (name: string) => (isPage ? name : `session-${name}`);
  const noticeId = idOf('login-notice');
  const isWrong = notice?.kind === 'invalid_credentials';
  // De un renglón: van arriba, en su lugar reservado. Los largos van junto al botón.
  const isAbove = isPage && (isWrong || notice?.kind === 'rate_limited');
  const noticeBox = notice ? (
    <LoginNotice id={noticeId} notice={notice} wait={wait} submitRef={submitRef} />
  ) : null;

  useEffect(() => {
    // Mientras se envía, los campos no aceptan el foco.
    if (isWrong && !isSending) setFocus('password');
    // En el diálogo el mensaje va sobre el botón: con el teclado abierto quedarían debajo.
    if (!notice || isSending || isPage) return;
    let release: (() => void) | undefined;
    // Después del foco, que `setFocus` también mueve con un `setTimeout`.
    const timer = setTimeout(() => {
      release = holdMessage(submitRef.current);
    });
    return () => {
      clearTimeout(timer);
      release?.();
    };
  }, [notice, isWrong, isSending, isPage, setFocus]);

  /** Error de un campo y los atributos que lo anuncian. */
  function problemOf(name: 'email' | 'password') {
    const key = formState.errors[name]?.type as FieldMessage | undefined;
    const id = idOf(`${name}-error`);
    return {
      aria: { 'aria-invalid': key !== undefined, 'aria-describedby': key && id },
      error: <ErrorReveal id={id} message={key && { key, content: t(key) }} />,
    };
  }
  const email = problemOf('email');
  const password = problemOf('password');

  return (
    <form
      noValidate
      aria-label={title}
      aria-busy={isBusy}
      onSubmit={(event) => {
        event.preventDefault();
        onStart?.();
        google.clearNotice();
        submit();
      }}
    >
      {header}
      {/* Lugar reservado: el aviso no mueve el formulario. */}
      {isPage ? (
        <div className="my-3 min-h-12 md:min-h-13">{isAbove ? noticeBox : banner}</div>
      ) : null}
      {/* Mientras se envía no se edita: la respuesta habla de lo que se envió. */}
      <div inert={isBusy}>
        <div className="space-y-4">
          <TextField
            {...register('email')}
            {...email.aria}
            id={idOf('email')}
            label={t('login.email')}
            icon={MailIcon}
            type="email"
            inputMode="email"
            autoComplete="email"
            autoCapitalize="none"
            spellCheck={false}
            required
          >
            {email.error}
          </TextField>
          <TextField
            {...register('password')}
            {...password.aria}
            aria-describedby={isWrong ? noticeId : password.aria['aria-describedby']}
            id={idOf('password')}
            label={t('login.password')}
            icon={LockIcon}
            type={isVisible ? 'text' : 'password'}
            autoComplete="current-password"
            autoCapitalize="none"
            spellCheck={false}
            required
            action={
              <PasswordEye
                isVisible={isVisible}
                onToggle={() => {
                  setIsVisible(!isVisible);
                }}
                controls={idOf('password')}
              />
            }
          >
            {password.error}
          </TextField>
        </div>
        <div className="mt-2 flex flex-wrap items-center justify-between gap-x-4">
          <ChoiceRow type="checkbox" {...register('keepSession')}>
            {t('login.keepSession')}
          </ChoiceRow>
          {/* En el diálogo no: cambiaría la pantalla que quedó debajo. */}
          {isPage ? (
            <EmailLink
              href={withReturnTo('/recover', returnTo)}
              getEmail={() => getValues('email')}
              className="link"
            >
              {t('login.forgot')}
            </EmailLink>
          ) : null}
        </div>
      </div>
      <TurnstileBox {...turnstile} />
      {noticeBox && !isAbove ? <div className="mb-3">{noticeBox}</div> : null}
      <SubmitButton
        ref={submitRef}
        isSending={isSending}
        isLocked={google.isSending}
        wait={wait}
        text={submitText}
      />
      {isPage ? (
        <div className="mt-3">
          <GoogleSignIn google={google} isLocked={isSending} />
        </div>
      ) : null}
      {children}
    </form>
  );
}
