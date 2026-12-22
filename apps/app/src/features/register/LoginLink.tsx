import { useRouter, useSearch } from '@tanstack/react-router';
import type { MouseEvent, ReactNode } from 'react';
import { useFormContext } from 'react-hook-form';
import type { RegisterFormValues } from './form-values.ts';

/** Enlace a "/login". El correo va en el estado del historial, nunca en la dirección. */
export function LoginLink({ children }: { children?: ReactNode }) {
  const router = useRouter();
  const { returnTo } = useSearch({ from: '/register' });
  const { getValues } = useFormContext<RegisterFormValues>();
  const href = returnTo ? `/login?${new URLSearchParams({ returnTo }).toString()}` : '/login';

  function open(event: MouseEvent) {
    // Con una tecla especial, el navegador abre otra pestaña.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    router.history.push(href, { loginEmail: getValues('email') });
  }

  return (
    <a href={href} onClick={open} className="link">
      {children}
    </a>
  );
}
