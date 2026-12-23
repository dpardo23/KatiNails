import type { InputHTMLAttributes, ReactNode } from 'react';

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  type: 'checkbox' | 'radio';
  /** Su texto lleva enlaces, de 44 px de alto: la casilla se alinea con esa línea. */
  hasLinks?: boolean;
  children: ReactNode;
}

/** Casilla u opción: toda la fila responde al toque. */
export function ChoiceRow({ children, hasLinks = false, ...input }: Props) {
  return (
    <label className={`flex min-h-11 cursor-pointer gap-3 ${hasLinks ? '' : 'py-2'}`}>
      <input
        {...input}
        className={`size-6 shrink-0 cursor-pointer accent-brand ${hasLinks ? 'mt-2.5' : 'mt-0.5'}`}
      />
      <span className={hasLinks ? 'min-w-0' : 'min-w-0 pt-0.5'}>{children}</span>
    </label>
  );
}
