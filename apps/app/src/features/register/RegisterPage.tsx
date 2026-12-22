import { getRouteApi } from '@tanstack/react-router';
import { useEffect } from 'react';
import { FormProvider, useWatch } from 'react-hook-form';
import { Trans, useTranslation } from 'react-i18next';
import { SpinnerIcon } from '../../components/icons.tsx';
import { useOnline } from '../../lib/use-online.ts';
import { AgeField, ConsentFields, KeepSessionField, LegalField } from './ChoiceFields.tsx';
import { ErrorSummary } from './ErrorSummary.tsx';
import { LoginLink } from './LoginLink.tsx';
import { PasswordFields } from './PasswordFields.tsx';
import { PhoneField } from './PhoneField.tsx';
import { SubmitNotice } from './SubmitNotice.tsx';
import { TextField } from './TextField.tsx';
import { TurnstileBox } from './TurnstileBox.tsx';
import { useRegistration } from './use-registration.ts';
import { useTurnstile } from './use-turnstile.ts';

const route = getRouteApi('/register');

export function RegisterPage() {
  const { t, i18n } = useTranslation();
  const { returnTo } = route.useSearch();
  const isOnline = useOnline();
  const turnstile = useTurnstile(i18n.language);
  const { form, submit, isSending, notice, summary, checkBreach } = useRegistration(
    returnTo,
    turnstile,
  );
  const hasAccepted = useWatch({ control: form.control, name: 'acceptLegal' });
  const title = t('register.title');

  useEffect(() => {
    document.title = t('common.pageTitle', { page: title });
  }, [t, title]);

  return (
    <main className="mx-auto w-full max-w-md px-4 pt-4 pb-12">
      <h1 className="text-3xl font-semibold tracking-title text-balance">{title}</h1>
      <p className="mt-2 text-muted">{t('register.intro')}</p>
      <FormProvider {...form}>
        <p className="mb-6">
          <Trans i18nKey="register.haveAccount" components={{ login: <LoginLink /> }} />
        </p>
        {summary ? <ErrorSummary problems={summary} /> : null}
        <form
          noValidate
          className="space-y-10"
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          {/* Mientras se envía no se edita: la respuesta habla de lo que se envió. */}
          <div inert={isSending} className="space-y-10">
            <section aria-labelledby="about-you" className="space-y-5">
              <h2 id="about-you" className="section-title">
                {t('register.aboutYou')}
              </h2>
              <TextField name="firstNames" autoComplete="given-name" required />
              <TextField name="paternalLastName" autoComplete="family-name" />
              {/* El segundo apellido no tiene un valor propio en el estándar de autocompletado. */}
              <TextField
                name="maternalLastName"
                autoComplete="off"
                hint={t('register.lastNameHint')}
              />
              <PhoneField />
              <TextField
                name="email"
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                required
              />
              <PasswordFields onLeavePassword={() => void checkBreach()} />
            </section>
            <AgeField />
            <ConsentFields />
          </div>
          <section aria-labelledby="finish">
            <h2 id="finish" className="section-title">
              {t('register.finish')}
            </h2>
            <LegalField />
            <KeepSessionField />
            <div className="mt-4 space-y-4">
              <TurnstileBox {...turnstile} />
              {notice ? <SubmitNotice notice={notice} hasFocus={!summary} /> : null}
              <button
                type="submit"
                disabled={!hasAccepted || !isOnline || isSending}
                aria-describedby={hasAccepted ? undefined : 'submit-hint'}
                className="button-primary"
              >
                {isSending ? <SpinnerIcon className="size-5 motion-safe:animate-spin" /> : null}
                {t(isSending ? 'register.submitting' : 'register.submit')}
              </button>
              <p id="submit-hint" className="min-h-12 text-muted">
                {hasAccepted ? null : t('register.submitHint')}
              </p>
            </div>
          </section>
        </form>
      </FormProvider>
    </main>
  );
}
