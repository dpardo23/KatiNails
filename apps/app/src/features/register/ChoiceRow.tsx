import type { InputHTMLAttributes, ReactNode } from 'react';

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  type: 'checkbox' | 'radio';
  /** Su texto lleva enlaces, que hacen más alto el renglón: la casilla se alinea con él. */
  hasLinks?: boolean;
  children: ReactNode;
}

/** Casilla u opción: toda la fila responde al toque. */
export function ChoiceRow({ children, hasLinks = false, ...input }: Props) {
  return (
    <label
      className={`flex min-h-11 cursor-pointer gap-3 ${hasLinks ? 'max-md:py-1.5' : 'py-[calc((2.75rem-1lh)/2)]'}`}
    >
      <input
        {...input}
        className={`size-5 shrink-0 cursor-pointer accent-brand lg:size-6 ${hasLinks ? 'mt-1.5 md:mt-3 lg:mt-2.5' : 'mt-[calc((1lh-1.25rem)/2)] lg:mt-0'}`}
      />
      <span className="min-w-0">{children}</span>
    </label>
  );
}
