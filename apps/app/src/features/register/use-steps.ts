import { getRouteApi } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import type { UseFormReturn } from 'react-hook-form';
import type { RegisterFormValues } from './form-values.ts';
import { findIssues } from './resolver.ts';
import { fieldsOf, nextPending, type Step, STEPS } from './steps.ts';

const route = getRouteApi('/register');

/** Paso a la vista. Vive en la dirección: "atrás" del teléfono vuelve a la pregunta anterior. */
export function useSteps({
  getValues,
  getFieldState,
  setFocus,
}: UseFormReturn<RegisterFormValues>) {
  const { step = 'name' } = route.useSearch();
  const navigate = route.useNavigate();
  const shown = useRef(step);

  function goTo(next: Step, options?: { replace: boolean }) {
    const isBack = STEPS.indexOf(next) < STEPS.indexOf(step);
    void navigate({
      search: (search) => ({ ...search, step: next }),
      // La pregunta sale hacia un lado y la otra entra por el contrario (styles.css).
      viewTransition: { types: [isBack ? 'back' : 'forward'] },
      ...options,
    });
  }

  useEffect(() => {
    // Al recargar, lo escrito se perdió: se vuelve a la primera pregunta sin responder.
    const pending = nextPending(findIssues(getValues()));
    if (STEPS.indexOf(step) > STEPS.indexOf(pending)) {
      void navigate({ search: (search) => ({ ...search, step: pending }), replace: true });
      return;
    }
    if (shown.current === step) return;
    shown.current = step;
    // El foco va a lo que falta corregir o al primer campo de la pregunta.
    const [first] = fieldsOf(step);
    const field = fieldsOf(step).find((name) => getFieldState(name).invalid) ?? first;
    if (field) setFocus(field);
  }, [step, getValues, getFieldState, setFocus, navigate]);

  return { step, goTo };
}
