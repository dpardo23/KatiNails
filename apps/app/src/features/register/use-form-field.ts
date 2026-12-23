import type { FocusEvent } from 'react';
import { useFormContext } from 'react-hook-form';
import type { FieldName, RegisterFormValues } from './form-values.ts';
import { issuesIn } from './resolver.ts';

/** La contraseña no puede llevar estos datos: al cambiar uno, se revisa de nuevo. */
const PASSWORD_DEPENDS_ON: readonly (keyof RegisterFormValues)[] = [
  'firstNames',
  'lastNames',
  'email',
];

export const errorId = (name: FieldName) => `${name}-error`;

/** Propiedades de `register` más la revisión de la contraseña, solo si la persona ya pasó por ella. */
export function useRegister() {
  const { register, trigger, formState, getFieldState } = useFormContext<RegisterFormValues>();
  const { touchedFields, isSubmitted } = formState;
  return (name: keyof RegisterFormValues, onLeave?: () => void) => {
    const revalidate = () => {
      if (!PASSWORD_DEPENDS_ON.includes(name)) return;
      if (isSubmitted || touchedFields.password) void trigger('password');
    };
    const props = register(name, {
      onChange: revalidate,
      onBlur: () => {
        revalidate();
        onLeave?.();
      },
    });
    return {
      ...props,
      onBlur: async (event: FocusEvent<HTMLInputElement>) => {
        // Pasar por un campo vacío no es un error: lo que falta se pide al continuar.
        if (event.target.value === '' && !getFieldState(name).invalid) return;
        await props.onBlur(event);
      },
    };
  };
}

/** Problema de un campo y los atributos que lo anuncian. */
export function useFieldIssue(name: FieldName, ...helpIds: string[]) {
  const { errors } = useFormContext<RegisterFormValues>().formState;
  const issue = issuesIn(errors)[name];
  const describedBy = [...(issue ? [errorId(name)] : []), ...helpIds].join(' ');
  return {
    issue,
    aria: {
      'aria-invalid': issue !== undefined,
      'aria-describedby': describedBy === '' ? undefined : describedBy,
    },
  };
}
