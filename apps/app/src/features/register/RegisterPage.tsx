import { EMAIL_MAX_LENGTH, FIRST_NAMES_MAX_LENGTH, LAST_NAMES_MAX_LENGTH } from '@katinails/domain';
import { getRouteApi } from '@tanstack/react-router';
import { useEffect } from 'react';
import { FormProvider, useWatch } from 'react-hook-form';
import { Trans, useTranslation } from 'react-i18next';
import { BrandLayout } from '../../components/BrandLayout.tsx';
import { MailIcon, SpinnerIcon, UserIcon } from '../../components/icons.tsx';
import { StepProgress } from '../../components/StepProgress.tsx';
import { TurnstileBox } from '../../components/TurnstileBox.tsx';
import { isInstalledApp } from '../../lib/installed-app.ts';
import { useOnline } from '../../lib/use-online.ts';
import { useTurnstile } from '../../lib/use-turnstile.ts';
import { GoogleSignIn } from '../google/GoogleSignIn.tsx';
import { useGoogleSignIn } from '../google/use-google-sign-in.ts';
import { AgeField, KeepSessionField, LegalField } from './ChoiceFields.tsx';
import { keepFocus } from '../../lib/keep-focus.ts';
import { LoginLink } from './LoginLink.tsx';
import { PasswordField } from './PasswordField.tsx';
import { LAST_STEP, type Step, STEPS } from './steps.ts';
import { SubmitNotice } from './SubmitNotice.tsx';
import { TextField } from './TextField.tsx';
import { useRegistration } from './use-registration.ts';

const route = getRouteApi('/register');

const TITLES = {
  name: 'register.nameTitle',
  email: 'register.emailTitle',
  password: 'register.passwordTitle',
  finish: 'register.finishTitle',
} as const satisfies Record<Step, string>;

const STEP_NAMES = {
  name: 'register.stepName',
  email: 'register.stepEmail',
  password: 'register.stepPassword',
  finish: 'register.stepFinish',
} as const satisfies Record<Step, string>;

const INTROS = { name: 'register.intro', email: 'register.emailIntro' } as const;

function StepFields({ step, checkBreach }: { step: Step; checkBreach: () => void }) {
  switch (step) {
    case 'name':
      return (
        <div className="grid items-start gap-4 md:grid-cols-2">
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
      );
    case 'email':
      return (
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
      );
    case 'password':
      return <PasswordField onLeave={checkBreach} />;
    case 'finish':
      return (
        <>
          <AgeField />
          <div className="mt-4 border-t border-line-soft pt-2">
            <LegalField />
            <KeepSessionField />
          </div>
        </>
      );
  }
}

interface StepButtonsProps {
  step: Step;
  isSending: boolean;
  isBusy: boolean;
  /** Está entrando con Google. */
  isBlocked: boolean;
  hasAccepted: boolean;
  onBack: () => void;
}

function StepButtons({
  step,
  isSending,
  isBusy,
  isBlocked,
  hasAccepted,
  onBack,
}: StepButtonsProps) {
  const { t } = useTranslation();
  const isOnline = useOnline();
  const isLast = step === LAST_STEP;
  const lastText = t(isSending ? 'register.submitting' : 'register.submit');
  return (
    <div className="flex flex-wrap gap-2">
      {step === 'name' ? null : (
        <button
          type="button"
          onMouseDown={keepFocus}
          onClick={onBack}
          disabled={isBusy}
          className="button-secondary"
        >
          {t('register.back')}
        </button>
      )}
      <button
        type="submit"
        onMouseDown={keepFocus}
        disabled={isBusy || isBlocked || (isLast && !(hasAccepted && isOnline))}
        aria-describedby={isLast && !hasAccepted ? 'submit-hint' : undefined}
        className="button-primary w-auto flex-1"
      >
        {isBusy ? <SpinnerIcon className="size-5 motion-safe:animate-spin" /> : null}
        {isLast ? lastText : t('register.next')}
      </button>
    </div>
  );
}

export function RegisterPage() {
  const { t, i18n } = useTranslation();
  const { returnTo } = route.useSearch();
  const turnstile = useTurnstile(i18n.language, 'register');
  const registration = useRegistration(returnTo, turnstile);
  const { form, step, entry, next, back, isSending, isChecking, notice, checkBreach } =
    registration;
  const google = useGoogleSignIn({
    keepSession: isInstalledApp,
    isLocked: isSending,
    onStart: registration.clearNotice,
    onEntered: registration.leaveSignedIn,
  });
  const hasAccepted = useWatch({ control: form.control, name: 'acceptLegal' });
  const pageTitle = t('register.title');
  const isLast = step === LAST_STEP;
  const current = STEPS.indexOf(step);
  const intro = step === 'name' || step === 'email' ? t(INTROS[step]) : null;

  useEffect(() => {
    document.title = t('common.pageTitle', { page: pageTitle });
  }, [t, pageTitle]);

  return (
    <FormProvider {...form}>
      <BrandLayout>
        <form
          noValidate
          aria-labelledby="question"
          onSubmit={(event) => {
            event.preventDefault();
            google.clearNotice();
            void next();
          }}
        >
          <StepProgress
            label={t('register.progress', { current: current + 1, total: STEPS.length })}
            names={STEPS.map((name) => t(STEP_NAMES[name]))}
            current={current}
          />
          <div key={step} data-entry={entry} className="step-question mt-8">
            <h1 id="question" className="text-title font-semibold tracking-title text-balance">
              {t(TITLES[step])}
            </h1>
            {intro ? <p className="mt-1 text-muted">{intro}</p> : null}
            {/* Mientras se envía no se edita: la respuesta habla de lo que se envió. */}
            <div inert={isSending || google.isSending} className="mt-6">
              <StepFields step={step} checkBreach={() => void checkBreach()} />
            </div>
          </div>
          <div inert={!isLast} className={isLast ? '' : 'h-0 overflow-hidden'}>
            <TurnstileBox {...turnstile} />
          </div>
          <div
            key={`${step}-actions`}
            data-entry={entry}
            className={`step-actions space-y-3 ${isLast ? 'mt-2' : 'mt-6'}`}
          >
            {notice ? <SubmitNotice notice={notice} /> : null}
            <StepButtons
              step={step}
              isSending={isSending}
              isBusy={isSending || isChecking}
              isBlocked={google.isSending}
              hasAccepted={hasAccepted}
              onBack={back}
            />
            {isLast ? (
              <p id="submit-hint" className="min-h-[2lh] text-muted">
                {hasAccepted ? null : t('register.submitHint')}
              </p>
            ) : null}
            {step === 'name' ? (
              <>
                <GoogleSignIn google={google} isLocked={isSending} />
                <p>
                  <Trans i18nKey="register.haveAccount" components={{ login: <LoginLink /> }} />
                </p>
              </>
            ) : null}
          </div>
        </form>
      </BrandLayout>
    </FormProvider>
  );
}
