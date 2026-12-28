import { useRouter } from '@tanstack/react-router';
import type { MouseEvent, ReactNode } from 'react';
import { keepFocus } from '../lib/keep-focus.ts';
import { rememberLoginEmail } from '../lib/login-email.ts';

interface Props {
  href: string;
  getEmail: () => string;
  className: string;
  children?: ReactNode;
}

/** Enlace que lleva el correo escrito en memoria: ni en la dirección ni en el historial. */
export function EmailLink({ href, getEmail, className, children }: Props) {
  const router = useRouter();

  function open(event: MouseEvent) {
    // Con una tecla especial, el navegador abre otra pestaña.
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    rememberLoginEmail(getEmail());
    router.history.push(href);
  }

  return (
    <a href={href} onMouseDown={keepFocus} onClick={open} className={className}>
      {children}
    </a>
  );
}
