import { useTranslation } from 'react-i18next';
import handsLarge from '../assets/hands-1800.avif';
import handsSmall from '../assets/hands-1000.avif';

/** La foto con su curva. En PC el borde se abre a la altura de las uñas; en tablet baja con ellas. */
const SHAPE = '[clip-path:url(#panel-low)] lg:[clip-path:url(#panel-side)]';

/**
 * Zona de marca: foto arriba en tablet y a la izquierda en PC. En celular no se ve ni se descarga.
 * Foto de Yan Krukau en Pexels (7020090), de uso libre.
 */
export function BrandPanel() {
  const { t } = useTranslation();
  return (
    <aside
      aria-label={t('brand.label')}
      className="relative hidden h-[min(26rem,38dvh)] md:block lg:sticky lg:top-0 lg:h-dvh"
    >
      <svg aria-hidden="true" className="absolute size-0">
        <clipPath id="panel-side" clipPathUnits="objectBoundingBox">
          <path d="M0 0H.88C.88 .1 .76 .16 .76 .3C.76 .45 1 .42 1 .61C1 .81 .8 .82 .8 1H0Z" />
        </clipPath>
        <clipPath id="panel-low" clipPathUnits="objectBoundingBox">
          <path d="M0 0H1V.74C.94 .92 .84 1 .7 1C.46 1 .4 .8 .2 .8C.1 .8 .04 .84 0 .9Z" />
        </clipPath>
      </svg>
      <div
        className={`absolute inset-0 translate-y-2.5 bg-gold lg:translate-x-3 lg:translate-y-0 ${SHAPE}`}
      />
      <div className={`absolute inset-0 bg-brand-300 ${SHAPE}`}>
        <img
          src={handsLarge}
          srcSet={`${handsSmall} 1000w, ${handsLarge} 1800w`}
          sizes="(width >= 64rem) 55vw, 100vw"
          alt=""
          loading="lazy"
          className="size-full object-cover object-[100%_56%]"
        />
      </div>
      <p className="absolute bottom-12 left-12 hidden max-w-72 text-xl font-semibold tracking-title text-balance lg:block">
        {t('brand.message')}
      </p>
    </aside>
  );
}
