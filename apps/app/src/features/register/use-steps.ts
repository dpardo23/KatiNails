import { getRouteApi, type RegisteredRouter, useRouter } from '@tanstack/react-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import type { UseFormReturn } from 'react-hook-form';
import type { FieldName, RegisterFormValues } from './form-values.ts';
import { findIssues } from './resolver.ts';
import { fieldsOf, nextPending, parseStep, type Step, STEPS } from './steps.ts';

declare module '@tanstack/react-router' {
  interface HistoryState {
    /** Preguntas del registro que están antes de esta en el historial. */
    trail?: Step[];
  }
}

const route = getRouteApi('/register');

/** Un segundo toque en "Continuar" cae dentro de este tiempo (ms). */
const DOUBLE_TAP = 350;
/** Con otro cambio en curso no se anima: el navegador cancelaría la animación anterior. */
const CHANGE = 600;

const isBefore = (one: Step, other: Step) => STEPS.indexOf(one) < STEPS.indexOf(other);

/** El router no anima los retrocesos por su cuenta: hay que pedírselo antes de cada uno. */
function goInHistory(router: RegisteredRouter, delta: number, viewTransition: boolean) {
  router.shouldViewTransition = viewTransition;
  router.history.go(delta);
}

/**
 * Paso a la vista. Vive en la dirección, y el historial guarda el camino: volver a una pregunta ya
 * vista retrocede hasta ella, así el "atrás" del teléfono y el de la pantalla coinciden.
 */
export function useSteps({
  getValues,
  getFieldState,
  setFocus,
}: UseFormReturn<RegisterFormValues>) {
  const { step = 'name' } = route.useSearch();
  const router = useRouter();
  const navigate = route.useNavigate();
  const [view, setView] = useState<{ step: Step; entry?: 'forward' | 'back' }>({ step });
  if (view.step !== step) {
    setView({ step, entry: isBefore(step, view.step) ? 'back' : 'forward' });
  }
  const [pathname] = useState(() => router.latestLocation.pathname);
  const isMounted = useRef(false);
  const shown = useRef(step);
  const shownAt = useRef(-Infinity);
  const movedAt = useRef(-Infinity);
  const isFocusKept = useRef(false);

  /** Falso si la persona ya se fue a otra pantalla: una respuesta tardía no la trae de vuelta. */
  const isOpen = useCallback(
    () => isMounted.current && router.latestLocation.pathname === pathname,
    [router, pathname],
  );

  /** El paso de este momento. Después de una espera, `step` puede ser viejo. */
  const currentStep = useCallback(
    () => parseStep(new URLSearchParams(router.latestLocation.searchStr).get('step')) ?? 'name',
    [router],
  );

  const goTo = useCallback(
    (next: Step, { keepFocus = false } = {}) => {
      const from = currentStep();
      const isMoving = performance.now() - movedAt.current < CHANGE;
      if (!isOpen() || isMoving || next === from) return;
      movedAt.current = performance.now();
      isFocusKept.current = keepFocus;
      const viewTransition = performance.now() - shownAt.current > CHANGE;
      const { trail = [] } = router.latestLocation.state;
      const visited = trail.lastIndexOf(next);
      if (visited >= 0) {
        goInHistory(router, visited - trail.length, viewTransition);
        return;
      }
      const isBack = isBefore(next, from);
      void navigate({
        search: (search) => ({ ...search, step: next }),
        state: { trail: isBack ? trail : [...trail, from] },
        replace: isBack,
        viewTransition,
      });
    },
    [router, navigate, isOpen, currentStep],
  );

  /** Sale del registro sin dejar sus preguntas en el historial. */
  function leaveTo(href: string) {
    const { trail = [] } = router.latestLocation.state;
    if (trail.length === 0) {
      router.history.replace(href);
      return;
    }
    const stop = router.history.subscribe(() => {
      stop();
      router.history.replace(href);
    });
    router.history.go(-trail.length);
  }

  const focusField = useCallback(
    (field: FieldName) => {
      // `setFocus` va a la primera opción de un grupo, aunque la elegida sea otra.
      const chosen = document.querySelector<HTMLInputElement>(`input[name="${field}"]:checked`);
      if (chosen) chosen.focus();
      else setFocus(field);
    },
    [setFocus],
  );

  /** La pregunta acaba de aparecer: un "Continuar" ahora es el segundo toque del anterior. */
  const isJustShown = () => performance.now() - shownAt.current < DOUBLE_TAP;

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  useEffect(() => {
    const hasChanged = shown.current !== step;
    if (hasChanged) {
      shown.current = step;
      shownAt.current = performance.now();
      movedAt.current = -Infinity;
    }
    // Al recargar, lo escrito se perdió: se vuelve a la primera pregunta sin responder.
    const pending = nextPending(findIssues(getValues()));
    if (isBefore(pending, step)) {
      goTo(pending);
      return;
    }
    if (!hasChanged) return;
    if (isFocusKept.current) {
      isFocusKept.current = false;
      return;
    }
    // El foco va a lo que falta corregir o al primer campo de la pregunta.
    const [first] = fieldsOf(step);
    const field = fieldsOf(step).find((name) => getFieldState(name).invalid) ?? first;
    if (field) focusField(field);
  }, [step, getValues, getFieldState, focusField, goTo]);

  return {
    step,
    entry: view.entry,
    goTo,
    leaveTo,
    isOpen,
    currentStep,
    isJustShown,
    focusField,
  };
}
