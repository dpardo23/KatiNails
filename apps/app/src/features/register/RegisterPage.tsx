import { EMAIL_MAX_LENGTH, FIRST_NAMES_MAX_LENGTH, LAST_NAMES_MAX_LENGTH } from '@katinails/domain';
import { getRouteApi } from '@tanstack/react-router';
import { useEffect } from 'react';
import { FormProvider, useWatch } from 'react-hook-form';
import { Trans, useTranslation } from 'react-i18next';
import { BrandPanel } from '../../components/BrandPanel.tsx';
import { MailIcon, SpinnerIcon, UserIcon } from '../../components/icons.tsx';
import { useOnline } from '../../lib/use-online.ts';
import { AgeField, KeepSessionField, LegalField } from './ChoiceFields.tsx';
import { ErrorSummary } from './ErrorSummary.tsx';
import { FormNails } from './FormNails.tsx';
import { LoginLink } from './LoginLink.tsx';
import { PasswordField } from './PasswordField.tsx';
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
    <FormProvider {...form}>
      <div className="lg:grid lg:grid-cols-[5fr_7fr] lg:items-start">
        <BrandPanel>
          <FormNails className="w-full" />
        </BrandPanel>
        <main className="mx-auto w-full max-w-2xl px-4 pt-3 pb-8 md:px-8 lg:pt-6 lg:pb-12">
          <div className="flex items-center justify-between gap-4">
            <div>
              <h1 className="text-title font-semibold tracking-title text-balance">{title}</h1>
              <p className="mt-1 text-muted">{t('register.intro')}</p>
            </div>
            <FormNails className="w-24 shrink-0 md:w-28 lg:hidden" />
          </div>
          <p className="mt-1 mb-4 md:mt-0">
            <Trans i18nKey="register.haveAccount" components={{ login: <LoginLink /> }} />
          </p>
          {summary ? <ErrorSummary issues={summary} /> : null}
          <form
            noValidate
            className="space-y-4 lg:space-y-5"
            onSubmit={(event) => {
              event.preventDefault();
              submit();
            }}
          >
            {/* Mientras se envía no se edita: la respuesta habla de lo que se envió. */}
            <div inert={isSending} className="space-y-4 lg:space-y-5">
              <div className="grid items-start gap-4 md:grid-cols-2 md:gap-5">
                <TextField
                  name="firstNames"
                  icon={UserIcon}
                  autoComplete="given-name"
                  maxLength={FIRST_NAMES_MAX_LENGTH}
                  required
                />
                <TextField
                  name="lastNames"
                  icon={UserIcon}
                  autoComplete="family-name"
                  maxLength={LAST_NAMES_MAX_LENGTH}
                  required
                />
              </div>
              <TextField
                name="email"
                icon={MailIcon}
                type="email"
                inputMode="email"
                autoComplete="email"
                autoCapitalize="none"
                spellCheck={false}
                maxLength={EMAIL_MAX_LENGTH}
                required
              />
              <PasswordField onLeave={() => void checkBreach()} />
              <AgeField />
            </div>
            <div className="border-t border-line-soft pt-2 lg:pt-3">
              <LegalField />
              <KeepSessionField />
            </div>
            <div className="space-y-3">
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
              <p id="submit-hint" className="min-h-[2lh] text-muted">
                {hasAccepted ? null : t('register.submitHint')}
              </p>
            </div>
          </form>
        </main>
      </div>
    </FormProvider>
  );
}
