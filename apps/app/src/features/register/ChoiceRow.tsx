import type { InputHTMLAttributes, ReactNode } from 'react';

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  type: 'checkbox' | 'radio';
  children: ReactNode;
}

/** Casilla u opción: toda la fila responde al toque. */
export function ChoiceRow({ children, ...input }: Props) {
  return (
    <label className="flex min-h-11 cursor-pointer gap-3 py-2">
      <input {...input} className="mt-0.5 size-6 shrink-0 cursor-pointer accent-brand" />
      <span className="min-w-0 pt-0.5">{children}</span>
    </label>
  );
}
