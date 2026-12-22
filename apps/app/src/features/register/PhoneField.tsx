import { PHONE_COUNTRIES } from '@katinails/domain';
import { useMemo } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { FieldError } from './FieldError.tsx';
import type { RegisterFormValues } from './form-values.ts';
import { useFieldProblem, useRegister } from './use-form-field.ts';

export function PhoneField() {
  const { t, i18n } = useTranslation();
  const register = useRegister();
  const { control } = useFormContext<RegisterFormValues>();
  const country = useWatch({ control, name: 'phoneCountry' });
  const { problem, aria } = useFieldProblem('phoneNumber', 'phoneNumber-hint');
  const countryNames = useMemo(
    () => new Intl.DisplayNames([i18n.language], { type: 'region' }),
    [i18n.language],
  );
  const example = PHONE_COUNTRIES.find(({ code }) => code === country)?.example ?? '';

  return (
    <div>
      <div className="grid grid-cols-[8.5rem_1fr] gap-x-3">
        <div>
          <label htmlFor="phoneCountry" className="field-label">
            {t('register.phoneCountry')}
          </label>
          <select
            {...register('phoneCountry')}
            id="phoneCountry"
            autoComplete="off"
            className="field field-select"
          >
            {PHONE_COUNTRIES.map(({ code, dialCode }) => (
              <option key={code} value={code}>
                {dialCode} {countryNames.of(code)}
              </option>
            ))}
          </select>
        </div>
        <div className="min-w-0">
          <label htmlFor="phoneNumber" className="field-label">
            {t('register.phone')}
          </label>
          <input
            {...register('phoneNumber')}
            {...aria}
            id="phoneNumber"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            required
            className="field"
          />
        </div>
      </div>
      <p id="phoneNumber-hint" className="field-hint">
        {t('register.phoneHint', { example })}
      </p>
      <FieldError name="phoneNumber" problem={problem} />
    </div>
  );
}
