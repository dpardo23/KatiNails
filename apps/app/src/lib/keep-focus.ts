import type { MouseEvent } from 'react';

/**
 * Tocar un botón o enlace no saca el foco del campo. Si saliera, el error aparecería en medio del
 * toque, movería el botón y el toque se perdería.
 */
export function keepFocus(event: MouseEvent) {
  event.preventDefault();
}

/** Después de `keepFocus`: el toque ya contó, y el campo muestra su error al dejarlo. */
export function leaveField({ target }: MouseEvent) {
  const { activeElement } = document;
  if (activeElement instanceof HTMLInputElement && activeElement !== target) activeElement.blur();
}
