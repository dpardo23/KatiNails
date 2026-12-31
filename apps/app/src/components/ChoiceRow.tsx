import type { InputHTMLAttributes, ReactNode } from 'react';
import { CheckIcon } from './icons.tsx';

/**
 * `links`: el texto lleva enlaces, que hacen más alto el renglón. `centered`: la casilla va a media
 * altura de un texto de varios renglones. `card`: opción que se elige.
 */
const LOOKS = {
  plain: { row: 'py-[calc((2.75rem-1lh)/2)]', box: 'mt-[calc((1lh-1.25rem)/2)] lg:mt-0' },
  links: { row: 'py-1.5', box: 'mt-1.5 lg:mt-1' },
  centered: { row: 'items-center py-[calc((2.75rem-1lh)/2)]', box: '' },
  card: { row: 'choice-card', box: '' },
};

interface Props extends InputHTMLAttributes<HTMLInputElement> {
  type: 'checkbox' | 'radio';
  look?: keyof typeof LOOKS;
  children: ReactNode;
}

/** Casilla u opción: toda la fila responde al toque. */
export function ChoiceRow({ children, look = 'plain', ...input }: Props) {
  const { row, box } = LOOKS[look];
  return (
    <label className={`flex min-h-11 cursor-pointer gap-3 ${row}`}>
      <span className={`relative size-5 shrink-0 lg:size-6 ${box}`}>
        <input {...input} className="choice peer" />
        <CheckIcon className="choice-mark" />
      </span>
      <span className="min-w-0">{children}</span>
    </label>
  );
}
