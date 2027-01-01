import type { ReactNode } from 'react';
import { BrandPanel } from './BrandPanel.tsx';

interface Props {
  /** Un formulario largo empieza arriba: en PC cabe entero junto a la foto. */
  isLong?: boolean;
  children: ReactNode;
}

/**
 * Pantallas de cuenta: la foto y, a su lado o debajo, lo que hay que hacer. En PC la foto sube hasta
 * el borde y la cabecera queda encima. El contenido empieza siempre a la misma altura: el título no
 * salta entre preguntas ni con errores.
 */
export function BrandLayout({ isLong = false, children }: Props) {
  return (
    <div className="overflow-x-clip lg:-mt-20 lg:grid lg:grid-cols-2">
      <BrandPanel />
      <main
        className={`mx-auto w-full max-w-md px-4 pt-4 pb-8 md:px-0 md:pt-10 ${isLong ? 'lg:pt-28' : 'lg:pt-[max(6rem,calc((100dvh-37rem)/2))]'}`}
      >
        {children}
      </main>
    </div>
  );
}
