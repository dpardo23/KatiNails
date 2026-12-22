import type { ReactNode } from 'react';
import { useFormContext } from 'react-hook-form';
import { Trans, useTranslation } from 'react-i18next';
import { ChoiceRow } from './ChoiceRow.tsx';
import { FieldError } from './FieldError.tsx';
import type { RegisterFormValues } from './form-values.ts';
import { useFieldProblem, useRegister } from './use-form-field.ts';

export function AgeField() {
  const { t } = useTranslation();
  const register = useRegister();
  const { problem, aria } = useFieldProblem('ageDeclaration');
  return (
    // El fieldset ya agrupa con su legend; lo obligatorio se anuncia en cada opción.
    <fieldset {...aria}>
      <legend className="section-title">{t('register.age')}</legend>
      <ChoiceRow
        type="radio"
        value="adult"
        id="ageDeclaration"
        required
        {...register('ageDeclaration')}
      >
        {t('register.ageAdult')}
      </ChoiceRow>
      <ChoiceRow type="radio" value="minor_14_18" required {...register('ageDeclaration')}>
        {t('register.ageMinor')}
      </ChoiceRow>
      <FieldError name="ageDeclaration" problem={problem} />
    </fieldset>
  );
}

export function ConsentFields() {
  const { t } = useTranslation();
  const { register } = useFormContext<RegisterFormValues>();
  return (
    <fieldset aria-describedby="consents-hint">
      <legend className="section-title">{t('register.consents')}</legend>
      <p id="consents-hint" className="mb-1 text-muted">
        {t('register.consentsHint')}
      </p>
      <ChoiceRow type="checkbox" {...register('consents.photos')}>
        {t('register.consentPhotos')}
      </ChoiceRow>
      <ChoiceRow type="checkbox" {...register('consents.promotions')}>
        {t('register.consentPromotions')}
      </ChoiceRow>
      <ChoiceRow type="checkbox" {...register('consents.health')}>
        {t('register.consentHealth')}
      </ChoiceRow>
    </fieldset>
  );
}

function DocumentLink({ href, children }: { href: string; children?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <a href={href} target="_blank" rel="noopener" className="link">
      {children}
      <span className="sr-only"> {t('register.newTab')}</span>
    </a>
  );
}

export function LegalField() {
  const register = useRegister();
  const { problem, aria } = useFieldProblem('acceptLegal');
  return (
    <div>
      <ChoiceRow type="checkbox" id="acceptLegal" required {...register('acceptLegal')} {...aria}>
        <Trans
          i18nKey="register.acceptLegal"
          components={{
            terms: <DocumentLink href="/terms" />,
            privacy: <DocumentLink href="/privacy" />,
          }}
        />
      </ChoiceRow>
      <FieldError name="acceptLegal" problem={problem} />
    </div>
  );
}

export function KeepSessionField() {
  const { t } = useTranslation();
  const { register } = useFormContext<RegisterFormValues>();
  return (
    <ChoiceRow type="checkbox" {...register('keepSession')}>
      {t('register.keepSession')}
    </ChoiceRow>
  );
}
