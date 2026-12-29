import type { TFunction } from 'i18next';
import { type ReactNode, useEffect, useRef } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { ErrorReveal } from '../../components/ErrorReveal.tsx';
import { CheckIcon, MailIcon, SpinnerIcon } from '../../components/icons.tsx';
import { keepFocus } from '../../lib/keep-focus.ts';
import { retryText } from '../../lib/retry-text.ts';
import { useOnline } from '../../lib/use-online.ts';
import { useResendWait } from '../../lib/use-resend-wait.ts';
import { isComplete } from '../../lib/code.ts';
import { CodeField } from '../../components/CodeField.tsx';
import { SignInAgainLink } from './SignInAgainLink.tsx';
import type { CommandProblem, Verification } from './use-verification.ts';

export const TITLE_ID = 'verify-email-title';
const INTRO_ID = 'verify-email-intro';
const ERROR_ID = 'code-error';

const FAILED = {
  verify: { withCode: 'errors.verifyFailed', plain: 'errors.verifyFailedNoCode' },
  resend: { withCode: 'errors.resendFailed', plain: 'errors.resendFailedNoCode' },
} as const;

function describe({ command, problem }: CommandProblem, t: TFunction): ReactNode {
  switch (problem.kind) {
    case 'code_invalid':
      return t('errors.codeInvalid', { count: problem.attemptsLeft });
    case 'code_unusable':
      return t('errors.codeUnusable');
    case 'rate_limited':
      return retryText(t, problem.seconds);
    case 'unreachable':
      return t('errors.unreachable');
    case 'signed_out':
      return <Trans i18nKey="errors.signedOut" components={{ login: <SignInAgainLink /> }} />;
    case 'failed':
      return problem.requestId === undefined
        ? t(FAILED[command].plain)
        : t(FAILED[command].withCode, { requestId: problem.requestId });
  }
}

interface Props {
  verification: Verification;
  heading: 'h1' | 'h2';
  /** "Más tarde", o "Continuar" con el correo verificado. */
  onLeave: () => void;
}

/** Formulario del código: el mismo en la pantalla y en el diálogo. */
// Pasa el límite desde antes de que existiera (18). Se parte cuando se vuelva a tocar este formulario.
// eslint-disable-next-line complexity
export function VerificationForm({ verification, heading: Heading, onLeave }: Props) {
  const { t } = useTranslation();
  const isOnline = useOnline();
  const wait = useResendWait();
  const { email, code, sending, failure, isVerified } = verification;
  const title = useRef<HTMLHeadingElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const resend = useRef<HTMLButtonElement>(null);
  const isBlocked = sending !== undefined || !isOnline;
  const problem = failure?.problem.kind;
  const isInvalid = problem === 'code_invalid' || problem === 'code_unusable';
  const message = failure && {
    key: failure.id,
    // La clave cambia el elemento: así el lector de pantalla repite un error igual al anterior.
    content: <span key={failure.id}>{describe(failure, t)}</span>,
  };

  useEffect(() => {
    field.current?.focus();
  }, []);

  useEffect(() => {
    if (isVerified) title.current?.focus();
  }, [isVerified]);

  useEffect(() => {
    if (!failure) return;
    // "Verificar" se desactiva al enviar: si tenía el foco, el navegador lo suelta.
    const isLost = failure.command === 'verify' && document.activeElement === document.body;
    // Con el código muerto, lo que sigue es pedir otro, si ya se puede.
    if (problem === 'code_unusable' && resend.current?.disabled === false) resend.current.focus();
    else if (isInvalid || isLost) field.current?.focus();
  }, [failure, isInvalid, problem]);

  return (
    <form
      noValidate
      aria-labelledby={TITLE_ID}
      aria-busy={sending !== undefined}
      onSubmit={(event) => {
        event.preventDefault();
        if (isComplete(code)) verification.verify();
        else field.current?.focus();
      }}
    >
      <span
        key={isVerified ? 'done' : 'mail'}
        className={`pop flex size-12 items-center justify-center rounded-full ${isVerified ? 'bg-success-soft text-success' : 'bg-selected text-brand'}`}
      >
        {isVerified ? <CheckIcon className="size-6" /> : <MailIcon className="size-6" />}
      </span>
      <Heading
        ref={title}
        id={TITLE_ID}
        tabIndex={-1}
        className="mt-4 text-title font-semibold tracking-title text-balance outline-none"
      >
        {t(isVerified ? 'verifyEmail.success' : 'verifyEmail.title')}
      </Heading>
      {isVerified ? null : (
        // Con el lugar reservado: el correo puede llegar después.
        <p id={INTRO_ID} className="mt-1 min-h-[2lh] wrap-anywhere text-muted md:min-h-[1lh]">
          {email ? (
            <Trans
              i18nKey="verifyEmail.sentTo"
              values={{ email }}
              components={{ email: <strong className="font-medium text-ink" /> }}
            />
          ) : null}
        </p>
      )}
      <div className="mt-6">
        <CodeField
          ref={field}
          label={t('verifyEmail.code')}
          code={code}
          onWrite={verification.write}
          isInvalid={isInvalid}
          isPainted={isVerified}
          describedBy={`${INTRO_ID} ${ERROR_ID}`}
        />
        <ErrorReveal id={ERROR_ID} message={message} />
      </div>
      <div className="mt-6">
        {isVerified ? (
          <button type="button" onClick={onLeave} className="button-primary">
            {t('register.next')}
          </button>
        ) : (
          <>
            <button
              type="submit"
              onMouseDown={keepFocus}
              disabled={isBlocked}
              className="button-primary"
            >
              {sending === 'verify' ? (
                <SpinnerIcon className="size-5 motion-safe:animate-spin" />
              ) : null}
              {t('verifyEmail.submit')}
            </button>
            <div className="mt-3 flex flex-col items-center md:flex-row md:justify-between">
              <button
                ref={resend}
                type="button"
                onClick={() => {
                  verification.resend();
                  field.current?.focus();
                }}
                disabled={isBlocked || wait > 0}
                className="link relative disabled:cursor-not-allowed disabled:text-muted"
              >
                {/* Encima del texto, que sigue ocupando su lugar: el botón no cambia de tamaño. */}
                {sending === 'resend' ? (
                  <SpinnerIcon className="absolute inset-0 m-auto size-5 motion-safe:animate-spin" />
                ) : null}
                <span className={sending === 'resend' ? 'opacity-0' : ''}>
                  {wait > 0
                    ? t('verifyEmail.resendIn', { seconds: wait })
                    : t('verifyEmail.resend')}
                </span>
              </button>
              <button type="button" onClick={onLeave} className="link">
                {t('verifyEmail.later')}
              </button>
            </div>
            {/* La cuenta del botón cambia cada segundo: al lector de pantalla solo se le dice cuándo
                empieza y cuándo termina. */}
            <p role="status" className="sr-only">
              {t(wait > 0 ? 'verifyEmail.resendWaiting' : 'verifyEmail.resendReady')}
            </p>
          </>
        )}
      </div>
    </form>
  );
}
