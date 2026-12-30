import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { loadGoogle } from '../../lib/google-identity.ts';
import { useOnline } from '../../lib/use-online.ts';

/** Lo más que se espera el botón antes de avisar (ms). Si llega después, igual aparece. */
const LIMIT = 10_000;
/** Medidas del botón grande de Google. */
const HEIGHT = 40;
const MAX_WIDTH = 400;

interface Size {
  /** Ancho que se le pide a Google. */
  width: number;
  /** Cuánto se agranda, parejo, para llenar su lugar. */
  scale: number;
}

function sizeFor(slot: HTMLElement): Size | undefined {
  const place = slot.getBoundingClientRect();
  if (place.height === 0) return undefined;
  // Hacia abajo: así, agrandado, nunca queda más bajo que su lugar.
  const width = Math.min(MAX_WIDTH, Math.floor((place.width * HEIGHT) / place.height));
  return { width, scale: place.width / width };
}

/** Dibuja el botón de Google dentro de `canvasRef`, del tamaño de `slotRef`. */
export function useGoogleButton(language: string) {
  const slotRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const isOnline = useOnline();
  const [size, setSize] = useState<Size>();
  const [isReady, setIsReady] = useState(false);
  const [isLate, setIsLate] = useState(false);
  const width = size?.width;
  // Sin conexión no se carga; lo ya dibujado se queda.
  const canLoad = isOnline || isReady;

  useLayoutEffect(() => {
    const slot = slotRef.current;
    const canvas = canvasRef.current;
    if (!slot || !canvas) return;
    const measure = () => {
      const next = sizeFor(slot);
      setSize((current) =>
        current?.width === next?.width && current?.scale === next?.scale ? current : next,
      );
      // Google le da su tamaño cuando ya está dibujado.
      setIsReady(canvas.offsetHeight > 0);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(slot);
    observer.observe(canvas);
    return () => {
      observer.disconnect();
    };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || width === undefined || !canLoad) return;
    let isActive = true;
    const giveUp = () => {
      if (isActive) setIsLate(true);
    };
    const timer = setTimeout(giveUp, LIMIT);
    loadGoogle().then((google) => {
      if (!isActive) return;
      google.renderButton(canvas, {
        type: 'standard',
        theme: 'outline',
        size: 'large',
        shape: 'pill',
        text: 'continue_with',
        logo_alignment: 'center',
        width,
        locale: language,
      });
    }, giveUp);
    return () => {
      isActive = false;
      clearTimeout(timer);
      setIsLate(false);
    };
  }, [language, width, canLoad]);

  return {
    slotRef,
    canvasRef,
    scale: size?.scale,
    isReady,
    isUnavailable: isLate && !isReady,
    isOnline,
  };
}
