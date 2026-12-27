import { useRouter, useSearch } from '@tanstack/react-router';
import type { MouseEvent, ReactNode } from 'react';
import { useFormContext } from 'react-hook-form';
import { rememberLoginEmail } from '../../lib/login-email.ts';
import type { RegisterFormValues } from './form-values.ts';
import { keepFocus } from '../../lib/keep-focus.ts';

/** Enlace a "/login". El correo va en memoria: ni en la dirección ni en el historial. */
export function LoginLink({ children }: { children?: ReactNode }) {
  const router = useRouter();
  const { returnTo } = useSearch({ from: '/register' });
  const { getValues } = useFormContext<RegisterFormValues>();
  const href = returnTo ? `/login?${new URLSearchParams({ returnTo }).toString()}` : '/login';

  function open(event: MouseEvent) {
    // Con una tecla especial, el navegador abre otra pestaña.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    rememberLoginEmail(getValues('email'));
    router.history.push(href);
  }

  return (
    <a href={href} onMouseDown={keepFocus} onClick={open} className="link-inline">
      {children}
    </a>
  );
}
