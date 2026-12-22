import { useFormContext } from 'react-hook-form';
import type { FieldName, RegisterFormValues } from './form-values.ts';
import { type FieldProblem, isFieldProblem } from './messages.ts';

/** Campos cuya validez depende de otro. Se revisan de nuevo solo si la persona ya pasó por ellos. */
const DEPENDENTS: Partial<Record<keyof RegisterFormValues, readonly FieldName[]>> = {
  firstNames: ['password'],
  paternalLastName: ['maternalLastName', 'password'],
  maternalLastName: ['password'],
  phoneCountry: ['phoneNumber', 'password'],
  phoneNumber: ['password'],
  email: ['password'],
  password: ['passwordConfirm'],
};

export const errorId = (name: FieldName) => `${name}-error`;

/** Propiedades de `register` más la revisión de los campos relacionados. */
export function useRegister() {
  const { register, trigger, formState } = useFormContext<RegisterFormValues>();
  const { touchedFields, isSubmitted } = formState;
  return (name: keyof RegisterFormValues, onLeave?: () => void) => {
    const revalidate = () => {
      const related = DEPENDENTS[name]?.filter((other) => isSubmitted || touchedFields[other]);
      if (related?.length) void trigger(related);
    };
    return register(name, {
      onChange: revalidate,
      onBlur: () => {
        revalidate();
        onLeave?.();
      },
    });
  };
}

/** Problema de un campo y los atributos que lo anuncian. */
export function useFieldProblem(name: FieldName, hintId?: string) {
  const { errors } = useFormContext<RegisterFormValues>().formState;
  const message = errors[name]?.message;
  const problem: FieldProblem | undefined = isFieldProblem(message) ? message : undefined;
  const describedBy = [hintId, problem && errorId(name)].filter(Boolean).join(' ');
  return {
    problem,
    aria: {
      'aria-invalid': problem !== undefined,
      'aria-describedby': describedBy === '' ? undefined : describedBy,
    },
  };
}
