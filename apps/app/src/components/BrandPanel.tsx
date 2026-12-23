import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';

/** Zona de marca al lado de la tarea, con su dibujo. Solo en escritorio (RNF-UI-001). */
export function BrandPanel({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <aside
      aria-label={t('brand.label')}
      className="hidden rounded-r-[2.5rem] bg-zone bg-radial-[circle_at_50%_38%] from-gold-100 to-zone to-70% px-12 lg:sticky lg:top-0 lg:flex lg:h-[calc(100dvh-5rem)] lg:flex-col lg:items-center lg:justify-center"
    >
      <div className="w-full max-w-sm">
        {children}
        <p className="mt-6 text-3xl font-semibold tracking-title text-balance">
          {t('brand.message')}
        </p>
      </div>
    </aside>
  );
}
