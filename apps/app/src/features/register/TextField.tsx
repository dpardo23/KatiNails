import type { ComponentType, InputHTMLAttributes, ReactNode } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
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

/** Campo de texto con su etiqueta, su límite de letras, su ayuda y su error. */
export function TextField({ name, icon: Icon, onLeave, action, help, maxLength, ...input }: Props) {
  const { t } = useTranslation();
  const register = useRegister();
  const { control } = useFormContext<RegisterFormValues>();
  const { length } = useWatch({ control, name });
  const { issue, aria } = useFieldIssue(name, ...(help?.ids ?? []));
  const max = maxLength ?? Infinity;
  return (
    <div className="min-w-0">
      <div className="mb-1 flex items-baseline justify-between gap-3 lg:mb-1.5">
        <label htmlFor={name} className="font-medium">
          {t(FIELD_LABELS[name])}
        </label>
        {length >= max * COUNTER_FROM ? (
          <span className="text-hint text-muted" aria-hidden="true">
            {t('register.counter', { count: length, max })}
          </span>
        ) : null}
      </div>
      <div className="group relative">
        <Icon className="pointer-events-none absolute inset-y-0 left-3.5 my-auto size-5 text-muted transition-colors duration-(--duration-quick) group-focus-within:text-brand" />
        <input
          type="text"
          {...input}
          {...register(name, onLeave)}
          {...aria}
          id={name}
          maxLength={maxLength}
          className={action ? 'field pr-14 pl-11' : 'field pl-11'}
        />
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
