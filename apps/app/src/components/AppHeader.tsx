import { LOCALES, type Locale } from '@katinails/domain';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ChevronIcon, GlobeIcon } from './icons.tsx';
import { changeLocale, currentLocale } from '../i18n/index.ts';

/** Nombre de cada idioma en ese mismo idioma. */
const LANGUAGE_NAMES: Record<Locale, string> = { es: 'Español', en: 'English', pt: 'Português' };

function LanguageSelect() {
  const { t } = useTranslation();
  return (
    <div className="relative">
      <GlobeIcon className="pointer-events-none absolute inset-y-0 left-3.5 my-auto size-5 text-muted" />
      <select
        aria-label={t('common.language')}
        value={currentLocale()}
        onChange={(event) => void changeLocale(event.target.value as Locale)}
        className="field w-auto cursor-pointer appearance-none rounded-full pr-10 pl-10.5 hover:border-brand"
      >
        {LOCALES.map((locale) => (
          <option key={locale} value={locale} lang={locale}>
            {LANGUAGE_NAMES[locale]}
          </option>
        ))}
      </select>
      <ChevronIcon className="pointer-events-none absolute inset-y-0 right-3 my-auto size-5 text-muted" />
    </div>
  );
}

export function AppHeader() {
  const { t } = useTranslation();
  return (
    <header className="relative z-1 flex w-full items-center justify-between px-4 py-1.5 md:h-20 md:px-8 lg:px-12">
      <Link
        to="/"
        translate="no"
        aria-label={t('common.home')}
        className="inline-flex min-h-11 items-center rounded text-lg font-semibold tracking-title text-ink lg:text-xl"
      >
        Katinails
      </Link>
      <LanguageSelect />
    </header>
  );
}
