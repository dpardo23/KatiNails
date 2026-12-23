import type { ReactNode } from 'react';
import { useFormContext } from 'react-hook-form';
import { Trans, useTranslation } from 'react-i18next';
import { ChoiceRow } from './ChoiceRow.tsx';
import { FieldError } from './FieldError.tsx';
import type { RegisterFormValues } from './form-values.ts';
import { useFieldIssue, useRegister } from './use-form-field.ts';

export function AgeField() {
  const { t } = useTranslation();
  const register = useRegister();
  const { issue, aria } = useFieldIssue('ageDeclaration');
  return (
    // El fieldset ya agrupa con su legend; lo obligatorio se anuncia en cada opción.
    <fieldset {...aria}>
      <legend className="mb-1.5 font-medium">{t('register.age')}</legend>
      <div className="grid gap-2 md:grid-cols-2 md:gap-3">
        <ChoiceRow
          type="radio"
          look="card"
          value="adult"
          id="ageDeclaration"
          required
          {...register('ageDeclaration')}
        >
          {t('register.ageAdult')}
        </ChoiceRow>
        <ChoiceRow
          type="radio"
          look="card"
          value="minor_14_18"
          required
          {...register('ageDeclaration')}
        >
          {t('register.ageMinor')}
        </ChoiceRow>
      </div>
      <FieldError name="ageDeclaration" issue={issue} />
    </fieldset>
  );
}

function DocumentLink({ href, children }: { href: string; children?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <a href={href} target="_blank" rel="noopener" className="link-inline">
      {children}
      <span className="sr-only"> {t('register.newTab')}</span>
    </a>
  );
}

export function LegalField() {
  const register = useRegister();
  const { issue, aria } = useFieldIssue('acceptLegal');
  return (
    <div>
      <ChoiceRow
        type="checkbox"
        look="links"
        id="acceptLegal"
        required
        {...register('acceptLegal')}
        {...aria}
      >
        <Trans
          i18nKey="register.acceptLegal"
          components={{
            terms: <DocumentLink href="/terms" />,
            privacy: <DocumentLink href="/privacy" />,
          }}
        />
      </ChoiceRow>
      <FieldError name="acceptLegal" issue={issue} />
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
