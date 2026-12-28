import { getRouteApi, Link } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { BrandLayout } from '../../components/BrandLayout.tsx';
import { ChoiceRow } from '../../components/ChoiceRow.tsx';
import { EmailLink } from '../../components/EmailLink.tsx';
import { ErrorReveal } from '../../components/ErrorReveal.tsx';
import { LockIcon, MailIcon, SpinnerIcon } from '../../components/icons.tsx';
import { PageTitle } from '../../components/PageTitle.tsx';
import { PasswordEye } from '../../components/PasswordEye.tsx';
import { TextField } from '../../components/TextField.tsx';
import { TurnstileBox } from '../../components/TurnstileBox.tsx';
import { useOnline } from '../../lib/use-online.ts';
import { useTurnstile } from '../../lib/use-turnstile.ts';
import type { FieldMessage } from './form.ts';
import { LoginNotice, NOTICE_ID } from './LoginNotice.tsx';
import { PolishStroke } from './PolishStroke.tsx';
import { useLogin } from './use-login.ts';

const route = getRouteApi('/login');

export function LoginPage() {
  const { t, i18n } = useTranslation();
  const { returnTo } = route.useSearch();
  const isOnline = useOnline();
  const turnstile = useTurnstile(i18n.language, 'login');
  const { form, submit, isSending, wait, notice } = useLogin(returnTo, turnstile);
  const { register, getValues, setFocus, formState } = form;
  const [isVisible, setIsVisible] = useState(false);
  const submitRef = useRef<HTMLButtonElement>(null);
  const title = t('login.title');
  const isWrong = notice?.kind === 'invalid_credentials';
  // De un renglón: van arriba, en su lugar reservado. Los largos van junto al botón.
  const isShort = isWrong || notice?.kind === 'rate_limited';
  const noticeBox = notice ? (
    <LoginNotice notice={notice} wait={wait} submitRef={submitRef} />
  ) : null;

  useEffect(() => {
    // Mientras se envía, los campos no aceptan el foco.
    if (isWrong && !isSending) setFocus('password');
  }, [isWrong, isSending, setFocus]);

  /** Error de un campo y los atributos que lo anuncian. */
  function problemOf(name: 'email' | 'password') {
    const key = formState.errors[name]?.type as FieldMessage | undefined;
    const id = `${name}-error`;
    return {
      aria: { 'aria-invalid': key !== undefined, 'aria-describedby': key && id },
      error: <ErrorReveal id={id} message={key && { key, content: t(key) }} />,
    };
  }
  const email = problemOf('email');
  const password = problemOf('password');

  return (
    <BrandLayout>
      <form
        noValidate
        aria-label={title}
        aria-busy={isSending}
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <PageTitle title={title} tabTitle={t('common.pageTitle', { page: title })} />
        {/* Lugar reservado: el aviso no mueve el formulario. */}
        <div className="my-3 min-h-12 md:min-h-13">{isShort ? noticeBox : <PolishStroke />}</div>
        {/* Mientras se envía no se edita: la respuesta habla de lo que se envió. */}
        <div inert={isSending}>
          <div className="space-y-4">
            <TextField
              {...register('email')}
              {...email.aria}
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
              aria-describedby={isWrong ? NOTICE_ID : password.aria['aria-describedby']}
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
            <EmailLink href="/recover" getEmail={() => getValues('email')} className="link">
              {t('login.forgot')}
            </EmailLink>
          </div>
        </div>
        <TurnstileBox {...turnstile} />
        {noticeBox && !isShort ? <div className="mb-3">{noticeBox}</div> : null}
        <button
          ref={submitRef}
          type="submit"
          disabled={isSending || wait > 0 || !isOnline}
          className="button-primary"
        >
          {isSending ? <SpinnerIcon className="size-5 motion-safe:animate-spin" /> : null}
          {t(isSending ? 'login.submitting' : 'login.submit')}
        </button>
        <p className="mt-3">
          <Trans
            i18nKey="login.noAccount"
            components={{
              register: <Link to="/register" search={{ returnTo }} className="link-inline" />,
            }}
          />
        </p>
      </form>
    </BrandLayout>
  );
}
