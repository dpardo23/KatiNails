import { useTranslation } from 'react-i18next';

/** Una uña almendrada con su esmalte. */
const NAIL = 'M-31 28V0C-31-36-15-66 0-66S31-36 31 0V28C31 50 17 60 0 60S-31 50-31 28Z';
const SHINE = 'M-17 26V2C-17-16-13-30-7-40';

/** Las cinco puntas de una mano, cada una con un tono de la marca. */
const NAILS = [
  { x: 62, y: 196, turn: -24, polish: 'fill-brand-strong', shine: 'stroke-brand-300' },
  { x: 130, y: 134, turn: -11, polish: 'fill-gold', shine: 'stroke-gold-100' },
  { x: 206, y: 112, turn: 0, polish: 'fill-brand', shine: 'stroke-brand-200' },
  { x: 282, y: 134, turn: 11, polish: 'fill-card', shine: 'stroke-line-soft' },
  { x: 350, y: 196, turn: 24, polish: 'fill-brand-300', shine: 'stroke-brand-50' },
];

/** Imagen temporal de la marca. Cuando esté el logotipo, se cambia solo aquí. */
function TemporaryLogo() {
  return (
    <svg viewBox="0 0 412 300" aria-hidden="true" className="w-full max-w-sm">
      {NAILS.map(({ x, y, turn, polish, shine }) => (
        <g key={x} transform={`translate(${String(x)} ${String(y)}) rotate(${String(turn)})`}>
          <path d={NAIL} className={polish} />
          <path d={SHINE} className={shine} fill="none" strokeWidth="5" strokeLinecap="round" />
        </g>
      ))}
    </svg>
  );
}

/** Zona de marca al lado de la tarea. Solo en escritorio (RNF-UI-001). */
export function BrandPanel() {
  const { t } = useTranslation();
  return (
    <aside
      aria-label={t('brand.label')}
      className="hidden rounded-r-[2.5rem] bg-zone px-12 lg:sticky lg:top-0 lg:flex lg:h-[calc(100dvh-5rem)] lg:flex-col lg:items-center lg:justify-center"
    >
      <div className="w-full max-w-sm">
        <TemporaryLogo />
        <p className="mt-4 text-3xl font-semibold tracking-title text-balance">
          {t('brand.message')}
        </p>
      </div>
    </aside>
  );
}
