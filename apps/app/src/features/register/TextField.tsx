import type { InputHTMLAttributes, ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { FieldError } from './FieldError.tsx';
import type { FieldName } from './form-values.ts';
import { FIELD_LABELS } from './messages.ts';
import { useFieldProblem, useRegister } from './use-form-field.ts';

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'name' | 'id' | 'onBlur'> {
  name: Exclude<FieldName, 'ageDeclaration' | 'acceptLegal'>;
  autoComplete: string;
  hint?: string;
  onLeave?: () => void;
  /** Control a la derecha, sobre el campo. */
  action?: ReactNode;
}

/** Campo de texto con su etiqueta, su ayuda y su error. */
export function TextField({ name, hint, onLeave, action, ...input }: Props) {
  const { t } = useTranslation();
  const register = useRegister();
  const hintId = hint ? `${name}-hint` : undefined;
  const { problem, aria } = useFieldProblem(name, hintId);
  return (
    <div>
      <label htmlFor={name} className="field-label">
        {t(FIELD_LABELS[name])}
      </label>
      <div className="relative">
        <input
          type="text"
          {...input}
          {...register(name, onLeave)}
          {...aria}
          id={name}
          className={action ? 'field pr-14' : 'field'}
        />
        {action}
      </div>
      {hint ? (
        <p id={hintId} className="field-hint">
          {hint}
        </p>
      ) : null}
      <FieldError name={name} problem={problem} />
    </div>
  );
}
