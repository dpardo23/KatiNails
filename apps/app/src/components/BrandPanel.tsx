import { useTranslation } from 'react-i18next';
import photoLarge from '../assets/nail-art-1800.avif';
import photoSmall from '../assets/nail-art-1000.avif';

interface Nail {
  left: number;
  right: number;
  top: number;
}

/** Tres uñas almendradas de distinto alto, en partes del panel. */
const NAILS: Nail[] = [
  { left: 0, right: 0.31, top: 0.2 },
  { left: 0.33, right: 0.64, top: 0.05 },
  { left: 0.66, right: 0.97, top: 0.14 },
];
/** Alto de la punta: donde los lados dejan de ser rectos. */
const TIP = 0.3;

/** Punta almendrada: sube por un lado, llega al centro y baja por el otro. */
function nailPath({ left, right, top }: Nail): string {
  const middle = (left + right) / 2;
  const curve = (right - left) * 0.24;
  const shoulder = top + TIP;
  const bend = top + TIP * 0.4;
  return [
    `M${String(left)} 1V${String(shoulder)}`,
    `C${String(left)} ${String(bend)} ${String(middle - curve)} ${String(top)} ${String(middle)} ${String(top)}`,
    `C${String(middle + curve)} ${String(top)} ${String(right)} ${String(bend)} ${String(right)} ${String(shoulder)}`,
    'V1',
  ].join('');
}

/** El mismo contorno, un poco por fuera de la uña. */
const outline = ({ left, right, top }: Nail) =>
  nailPath({ left: left - 0.01, right: right + 0.01, top: top - 0.022 });

/**
 * Zona de marca: la foto se ve a través de tres uñas. A la izquierda en PC y arriba en tablet; en
 * celular no se ve ni se descarga. Foto 4aEkXAhkAVQ de Unsplash, de uso libre.
 */
export function BrandPanel() {
  const { t } = useTranslation();
  return (
    <aside
      aria-label={t('brand.label')}
      className="relative hidden h-[min(26rem,36dvh)] md:block lg:sticky lg:top-0 lg:h-dvh"
    >
      <svg
        aria-hidden="true"
        viewBox="0 0 1 1"
        preserveAspectRatio="none"
        className="absolute inset-0 size-full overflow-visible"
      >
        <clipPath id="nails" clipPathUnits="objectBoundingBox">
          {NAILS.map((nail) => (
            <path key={nail.left} d={nailPath(nail)} />
          ))}
        </clipPath>
        {NAILS.map((nail) => (
          <path
            key={nail.left}
            d={outline(nail)}
            className="fill-none stroke-brand-300"
            vectorEffect="non-scaling-stroke"
          />
        ))}
      </svg>
      <img
        src={photoLarge}
        srcSet={`${photoSmall} 1000w, ${photoLarge} 1800w`}
        sizes="(width >= 64rem) 55vw, 100vw"
        alt=""
        loading="lazy"
        className="absolute inset-0 size-full bg-zone object-cover [clip-path:url(#nails)]"
      />
    </aside>
  );
}
