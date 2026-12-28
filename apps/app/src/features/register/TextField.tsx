import type { ComponentProps, ReactNode } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { CheckIcon } from '../../components/icons.tsx';
import { TextField as BaseField } from '../../components/TextField.tsx';
import { FieldError } from './FieldError.tsx';
import type { FieldName, RegisterFormValues } from './form-values.ts';
import { FIELD_LABELS } from './messages.ts';
import { useFieldIssue, useRegister } from './use-form-field.ts';

/** El contador aparece cuando ya se usó esta parte del máximo: antes solo distrae. */
const COUNTER_FROM = 0.8;

interface Props extends Omit<ComponentProps<typeof BaseField>, 'name' | 'label' | 'children'> {
  name: Exclude<FieldName, 'ageDeclaration' | 'acceptLegal'>;
  autoComplete: string;
  onLeave?: () => void;
  /** Ayuda debajo del campo, y los ids que la describen. */
  help?: { ids: string[]; content: ReactNode };
}

/** Campo del registro: suma el límite de letras, el check, la ayuda y el error. */
export function TextField({ name, onLeave, action, help, maxLength, ...input }: Props) {
  const { t } = useTranslation();
  const register = useRegister();
  const { control, formState } = useFormContext<RegisterFormValues>();
  const { length } = useWatch({ control, name });
  const { issue, aria } = useFieldIssue(name, ...(help?.ids ?? []));
  const max = maxLength ?? Infinity;
  // El check sale al dejar el campo, igual que el error.
  const isRight = Boolean(formState.touchedFields[name]) && length > 0 && !issue;
  return (
    <BaseField
      {...input}
      {...register(name, onLeave)}
      {...aria}
      label={t(FIELD_LABELS[name])}
      maxLength={maxLength}
      action={
        <>
          {length >= max * COUNTER_FROM ? (
            <span className="absolute top-1.5 right-3 text-hint text-muted" aria-hidden="true">
              {t('register.counter', { count: length, max })}
            </span>
          ) : null}
          {isRight && !action ? (
            <CheckIcon className="pop pointer-events-none absolute right-3.5 bottom-2 size-5 text-success" />
          ) : null}
          {action}
        </>
      }
    >
      {maxLength ? (
        // Siempre presente, y con el mismo texto mientras siga lleno: se anuncia una sola vez.
        <p id={`${name}-limit`} role="status" className="text-hint text-warning not-empty:mt-1.5">
          {length >= maxLength ? t('errors.maxLength', { max: maxLength }) : null}
        </p>
      ) : null}
      <FieldError name={name} issue={issue} />
      {help?.content}
    </BaseField>
  );
}
