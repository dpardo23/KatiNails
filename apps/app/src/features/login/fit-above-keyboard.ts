/** Desliza lo justo para que ese elemento se vea entero. */
const show = (element: Element | null) => element?.scrollIntoView({ block: 'nearest' });

/**
 * El teclado del teléfono tapa la página sin achicarla: solo cambia `visualViewport`. El diálogo toma
 * ese alto para deslizarse por dentro, y sigue mostrando el campo con foco.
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
    if (dialog.contains(activeElement)) show(activeElement);
  };
  fit();
  viewport.addEventListener('resize', fit);
  return () => {
    viewport.removeEventListener('resize', fit);
  };
}

/**
 * Con un mensaje, lo que importa es él y el botón que tiene debajo: quedan a la vista mientras se abre
 * el teclado. Después de abrirlo, el navegador desliza por su cuenta hacia el campo con foco, y puede
 * taparlos: se vuelve a ellos una vez por cada cambio de alto. Termina cuando la persona toca, desliza,
 * escribe o cambia de campo: desde ahí manda ella.
 */
export function holdMessage(button: HTMLElement | null): () => void {
  const hold = new AbortController();
  const { signal } = hold;
  const release = () => {
    hold.abort();
  };
  const dialog = button?.closest('dialog');
  if (!dialog) return release;
  let returns = 1;
  show(button);
  dialog.addEventListener(
    'scroll',
    () => {
      if (returns === 0) return;
      const { scrollTop } = dialog;
      show(button);
      if (dialog.scrollTop !== scrollTop) returns -= 1;
    },
    { signal },
  );
  window.visualViewport?.addEventListener(
    'resize',
    () => {
      returns += 1;
      show(button);
    },
    { signal },
  );
  for (const gesture of ['pointerdown', 'wheel', 'keydown', 'input', 'focusin']) {
    dialog.addEventListener(gesture, release, { signal, passive: true });
  }
  return release;
}
