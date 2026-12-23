import { useId } from 'react';

/** Una uña almendrada, su brillo y el esmalte que sube desde la cutícula. */
const NAIL = 'M-31 28V0C-31-36-15-66 0-66S31-36 31 0V28C31 50 17 60 0 60S-31 50-31 28Z';
const SHINE = 'M-17 26V2C-17-16-13-30-7-40';
const POLISH = 'M-32-62Q0-84 32-62V62H-32Z';

/** Las cinco puntas de una mano, cada una con un tono de la marca. */
const NAILS = [
  { x: 62, y: 196, turn: -24, polish: 'fill-brand-strong' },
  { x: 130, y: 134, turn: -11, polish: 'fill-gold' },
  { x: 206, y: 112, turn: 0, polish: 'fill-brand' },
  { x: 282, y: 134, turn: 11, polish: 'fill-brand-600' },
  { x: 350, y: 196, turn: 24, polish: 'fill-brand-500' },
];

/**
 * Mano de uñas al natural: cada `true` pinta una. Adorno e imagen temporal de la marca; cuando
 * esté el logotipo, se cambia solo aquí.
 */
export function NailArt({ painted, className }: { painted: boolean[]; className: string }) {
  const clip = useId();
  return (
    <svg viewBox="0 0 412 280" aria-hidden="true" className={className} data-testid="nail-art">
      <clipPath id={clip}>
        <path d={NAIL} />
      </clipPath>
      {NAILS.map(({ x, y, turn, polish }, index) => (
        <g key={x} transform={`translate(${String(x)} ${String(y)}) rotate(${String(turn)})`}>
          <g className="nail" style={{ animationDelay: `${String(index * 50)}ms` }}>
            <path d={NAIL} className="fill-brand-200" />
            <g clipPath={`url(#${clip})`}>
              <path
                d={POLISH}
                data-painted={painted[index]}
                className={`translate-y-[8.5rem] transition-[translate] duration-(--duration-slow) ease-smooth data-[painted=true]:translate-y-0 ${polish}`}
              />
            </g>
            <path
              d={SHINE}
              className="stroke-white/60"
              fill="none"
              strokeWidth="5"
              strokeLinecap="round"
            />
          </g>
        </g>
      ))}
    </svg>
  );
}
