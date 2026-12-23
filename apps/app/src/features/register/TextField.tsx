import type { ComponentType, InputHTMLAttributes, ReactNode } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { CheckIcon } from '../../components/icons.tsx';
import { FieldError } from './FieldError.tsx';
import type { FieldName, RegisterFormValues } from './form-values.ts';
import { FIELD_LABELS } from './messages.ts';
import { useFieldIssue, useRegister } from './use-form-field.ts';

/** El contador aparece cuando ya se usó esta parte del máximo: antes solo distrae. */
const COUNTER_FROM = 0.8;

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'name' | 'id' | 'onBlur'> {
  name: Exclude<FieldName, 'ageDeclaration' | 'acceptLegal'>;
  autoComplete: string;
  /** Dibujo a la izquierda, dentro del campo. */
  icon: ComponentType<{ className?: string }>;
  onLeave?: () => void;
  /** Control a la derecha, sobre el campo. */
  action?: ReactNode;
  /** Ayuda debajo del campo, y los ids que la describen. */
  help?: { ids: string[]; content: ReactNode };
}

/** Campo de texto con etiqueta flotante, su límite de letras, su ayuda y su error. */
export function TextField({ name, icon: Icon, onLeave, action, help, maxLength, ...input }: Props) {
  const { t } = useTranslation();
  const register = useRegister();
  const { control, formState } = useFormContext<RegisterFormValues>();
  const { length } = useWatch({ control, name });
  const { issue, aria } = useFieldIssue(name, ...(help?.ids ?? []));
  const max = maxLength ?? Infinity;
  // El check sale al dejar el campo, igual que el error.
  const isRight = Boolean(formState.touchedFields[name]) && length > 0 && !issue;
  return (
    <div className="min-w-0">
      <div className="group relative">
        {/* El espacio en `placeholder` le dice al CSS si el campo está vacío. */}
        <input
          type="text"
          placeholder=" "
          {...input}
          {...register(name, onLeave)}
          {...aria}
          id={name}
          maxLength={maxLength}
          className="field field-floating peer"
        />
        <Icon className="pointer-events-none absolute inset-y-0 left-3.5 my-auto size-5 text-muted transition-colors duration-(--duration-quick) group-focus-within:text-brand" />
        <label htmlFor={name} className="floating-label">
          {t(FIELD_LABELS[name])}
        </label>
        {length >= max * COUNTER_FROM ? (
          <span className="absolute top-1.5 right-3 text-hint text-muted" aria-hidden="true">
            {t('register.counter', { count: length, max })}
          </span>
        ) : null}
        {isRight && !action ? (
          <CheckIcon className="pop pointer-events-none absolute right-3.5 bottom-2 size-5 text-success" />
        ) : null}
        {action}
      </div>
      {maxLength ? (
        // Siempre presente, y con el mismo texto mientras siga lleno: se anuncia una sola vez.
        <p id={`${name}-limit`} role="status" className="text-hint text-warning not-empty:mt-1.5">
          {length >= maxLength ? t('errors.maxLength', { max: maxLength }) : null}
        </p>
      ) : null}
      <FieldError name={name} issue={issue} />
      {help?.content}
    </div>
  );
}
