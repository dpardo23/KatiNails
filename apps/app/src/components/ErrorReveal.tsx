import { type ReactNode, useEffect, useState } from 'react';
import { AlertIcon } from './icons.tsx';

/** Lo que tarda en cerrarse: `--duration-base` (ms). */
const CLOSING = 300;

interface Message {
  /** Cambia cuando el mensaje es otro. */
  key: string;
  content: ReactNode;
}

/**
 * Error debajo de un campo. El contenedor siempre está para que el lector de pantalla lo anuncie. Al
 * corregir, el último error se queda hasta que termina de cerrarse.
 */
export function ErrorReveal({ id, message }: { id: string; message: Message | undefined }) {
  const [last, setLast] = useState(message);
  if (message && message.key !== last?.key) setLast(message);
  const shown = message ?? last;
  const isLeaving = !message && last !== undefined;

  // Con un tiempo y no con `transitionend`: si se corrige antes de que abra, ese evento no llega.
  useEffect(() => {
    if (!isLeaving) return;
    const timer = setTimeout(() => {
      setLast(undefined);
    }, CLOSING);
    return () => {
      clearTimeout(timer);
    };
  }, [isLeaving]);

  return (
    <div id={id} aria-live="polite">
      {shown ? (
        <div className="reveal" data-leaving={isLeaving}>
          {/* El margen del recorte deja ver entero el anillo de foco del enlace. */}
          <div className="min-h-0 overflow-clip [overflow-clip-margin:0.5rem]">
            <div className="flex gap-2 pt-1.5 text-danger">
              <AlertIcon className="icon-line" />
              <p className="min-w-0 text-pretty wrap-anywhere">{shown.content}</p>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
