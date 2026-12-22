import { useTranslation } from 'react-i18next';
import { useOnline } from '../lib/use-online.ts';

/** Aviso fijo arriba. Va sobre la página, así no mueve lo que la persona está leyendo. */
export function OfflineBanner() {
  const { t } = useTranslation();
  const isOnline = useOnline();
  return (
    <div role="status" className="fixed inset-x-0 top-0 z-10">
      {isOnline ? null : (
        <p className="bg-ink px-4 pt-[calc(var(--safe-top)+0.5rem)] pb-2 text-center font-semibold text-white">
          {t('common.offline')}
        </p>
      )}
    </div>
  );
}
