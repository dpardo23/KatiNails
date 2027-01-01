import { PHONE_COUNTRIES } from '@katinails/domain';
import { useMemo } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { Trans, useTranslation } from 'react-i18next';
import { ErrorReveal } from '../../components/ErrorReveal.tsx';
import { CheckIcon, ChevronIcon, SmartphoneIcon } from '../../components/icons.tsx';
import { TextField } from '../../components/TextField.tsx';
import type { OnboardingFormValues, PhoneProblem } from './form.ts';
import { LoginButton } from './LoginButton.tsx';

/** Se ve solo el prefijo. La lista va encima, transparente y a 16 px, con el nombre de cada país. */
function CountrySelect() {
  const { t, i18n } = useTranslation();
  const { control, register, getValues, trigger } = useFormContext<OnboardingFormValues>();
  const country = useWatch({ control, name: 'phoneCountry' });
  const names = useMemo(
    () => new Intl.DisplayNames([i18n.language], { type: 'region' }),
    [i18n.language],
  );
  const select = register('phoneCountry', {
    onChange: () => {
      if (getValues('phoneNumber')) void trigger('phoneNumber');
    },
  });
  return (
    <div className="country">
      <span aria-hidden="true">
        {PHONE_COUNTRIES.find(({ code }) => code === country)?.dialCode}
      </span>
      <ChevronIcon className="size-4 text-muted" />
      <select
        {...select}
        aria-label={t('register.phoneCountry')}
        autoComplete="off"
        className="language-list"
      >
        {PHONE_COUNTRIES.map(({ code, dialCode }) => (
          <option key={code} value={code}>
            {dialCode} {names.of(code)}
          </option>
        ))}
      </select>
    </div>
  );
}

function IssueText({ problem, onLogin }: { problem: PhoneProblem; onLogin: () => void }) {
  const { t } = useTranslation();
  if (problem === 'phone_format') return t('errors.phoneFormat');
  if (problem === 'field_rejected') return t('errors.fieldRejected');
  return (
    <>
      <Trans
        i18nKey="errors.phoneTaken"
        components={{ login: <LoginButton onClick={onLogin} /> }}
      />
      <span className="mt-1 block">{t('errors.phoneTakenSalon')}</span>
    </>
  );
}

/** Celular con su país. Se puede dejar vacío. */
export function PhoneField({ onLogin }: { onLogin: () => void }) {
  const { t } = useTranslation();
  const { control, register, formState } = useFormContext<OnboardingFormValues>();
  const number = useWatch({ control, name: 'phoneNumber' });
  const problem = formState.errors.phoneNumber?.type as PhoneProblem | undefined;
  const isRight = formState.touchedFields.phoneNumber && number !== '' && !problem;
  return (
    <div>
      {/* Con la letra muy grande no caben en un renglón: el número baja al siguiente. */}
      <div className="flex flex-wrap gap-2">
        <CountrySelect />
        <div className="min-w-[min(10rem,100%)] flex-1">
          <TextField
            {...register('phoneNumber')}
            label={t('register.phone')}
            icon={SmartphoneIcon}
            type="tel"
            autoComplete="tel-national"
            maxLength={20}
            aria-invalid={problem !== undefined}
            aria-describedby={`${problem ? 'phoneNumber-error ' : ''}phoneNumber-hint`}
            action={
              isRight ? (
                <CheckIcon className="pop pointer-events-none absolute right-3.5 bottom-2 size-5 text-success" />
              ) : null
            }
          />
        </div>
      </div>
      <ErrorReveal
        id="phoneNumber-error"
        message={
          problem && { key: problem, content: <IssueText problem={problem} onLogin={onLogin} /> }
        }
      />
      <p id="phoneNumber-hint" className="field-hint">
        {t('googleOnboarding.phoneLater')}
      </p>
    </div>
  );
}
