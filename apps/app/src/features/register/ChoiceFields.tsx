import { useFormContext } from 'react-hook-form';
import { Trans, useTranslation } from 'react-i18next';
import { ChoiceRow } from '../../components/ChoiceRow.tsx';
import { DocumentLink } from '../../components/DocumentLink.tsx';
import { FieldError } from './FieldError.tsx';
import type { RegisterFormValues } from './form-values.ts';
import { useFieldIssue, useRegister } from './use-form-field.ts';

export function AgeField() {
  const { t } = useTranslation();
  const register = useRegister();
  const { issue, aria } = useFieldIssue('ageDeclaration');
  // Pasar de largo no es un error: la edad se revisa al enviar.
  const age = { ...register('ageDeclaration'), onBlur: undefined };
  return (
    // El fieldset ya agrupa con su legend; lo obligatorio se anuncia en cada opción.
    <fieldset {...aria}>
      <legend className="mb-1.5 font-medium">{t('register.age')}</legend>
      <div className="grid gap-2">
        <ChoiceRow type="radio" look="card" value="adult" id="ageDeclaration" required {...age}>
          {t('register.ageAdult')}
        </ChoiceRow>
        <ChoiceRow type="radio" look="card" value="minor_14_18" required {...age}>
          {t('register.ageMinor')}
        </ChoiceRow>
      </div>
      <FieldError name="ageDeclaration" issue={issue} />
    </fieldset>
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
            terms: <DocumentLink href="/terms" className="link-inline" />,
            privacy: <DocumentLink href="/privacy" className="link-inline" />,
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
