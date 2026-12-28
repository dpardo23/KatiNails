import type { ReactNode, Ref } from 'react';
import { AlertIcon } from './icons.tsx';

interface Props {
  ref: Ref<HTMLDivElement>;
  id?: string;
  children: ReactNode;
}

/** Mensaje de un envío que no terminó. Puede recibir el foco. */
export function FormNotice({ ref, id, children }: Props) {
  return (
    <div ref={ref} id={id} role="alert" tabIndex={-1} className="notice enter flex gap-2">
      <AlertIcon className="icon-line text-danger" />
      <div className="min-w-0 space-y-1 wrap-anywhere">{children}</div>
    </div>
  );
}
