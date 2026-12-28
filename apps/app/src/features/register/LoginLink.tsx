import { useSearch } from '@tanstack/react-router';
import type { ReactNode } from 'react';
import { useFormContext } from 'react-hook-form';
import { EmailLink } from '../../components/EmailLink.tsx';
import type { RegisterFormValues } from './form-values.ts';

/** Enlace a "/login" con el correo ya escrito. */
export function LoginLink({ children }: { children?: ReactNode }) {
  const { returnTo } = useSearch({ from: '/register' });
  const { getValues } = useFormContext<RegisterFormValues>();
  const href = returnTo ? `/login?${new URLSearchParams({ returnTo }).toString()}` : '/login';
  return (
    <EmailLink href={href} getEmail={() => getValues('email')} className="link-inline">
      {children}
    </EmailLink>
  );
}
