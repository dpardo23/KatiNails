import type { ReactNode } from 'react';

/** "iniciar sesión" dentro de un error. No es un enlace: primero cierra la sesión abierta. */
export const LoginButton = ({
  onClick,
  children,
}: {
  onClick: () => void;
  children?: ReactNode;
}) => (
  <button type="button" onClick={onClick} className="link-inline">
    {children}
  </button>
);
