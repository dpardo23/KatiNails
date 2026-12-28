import type { MouseEvent } from 'react';

/** Con una tecla especial, el navegador abre el enlace en otra pestaña o ventana: esta no cambia. */
export const opensElsewhere = (event: MouseEvent): boolean =>
  event.metaKey || event.ctrlKey || event.shiftKey || event.altKey;
