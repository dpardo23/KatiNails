/** Desliza lo justo para que ese elemento se vea entero. */
export const showEnd = (element: Element | null) => element?.scrollIntoView({ block: 'nearest' });

/**
 * El teclado del teléfono tapa la página sin achicarla: solo cambia `visualViewport`. El diálogo toma
 * ese alto para deslizarse por dentro, y sigue mostrando el campo con foco y, si hay un mensaje, el
 * botón que tiene debajo.
 */
export function fitAboveKeyboard(dialog: HTMLElement | null): (() => void) | undefined {
  const viewport = window.visualViewport;
  if (!dialog || !viewport) return undefined;
  let last = 0;
  const fit = () => {
    // Acercar con los dedos también lo achica: por la escala, da lo mismo que sin acercar.
    const height = Math.round(viewport.height * viewport.scale);
    if (height === last) return;
    last = height;
    dialog.style.setProperty('--visible-height', `${String(height)}px`);
    const { activeElement } = document;
    if (dialog.contains(activeElement)) showEnd(activeElement);
    if (dialog.querySelector('[role=alert]')) showEnd(dialog.querySelector('[type=submit]'));
  };
  fit();
  viewport.addEventListener('resize', fit);
  return () => {
    viewport.removeEventListener('resize', fit);
  };
}
