import { LOCALES, type Locale } from '@katinails/domain';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { ChevronIcon, GlobeIcon } from './icons.tsx';
// Dentro del código: pedirlo aparte retrasa la primera pantalla.
import logo from '../assets/logo.svg?inline';
import { currentLocale, localePreference } from '../i18n/index.ts';

/** Nombre de cada idioma en ese mismo idioma. */
const LANGUAGE_NAMES: Record<Locale, string> = { es: 'Español', en: 'English', pt: 'Português' };

/**
 * Se ve como un texto con ícono. La lista real va encima, transparente y a 16 px, para que el
 * iPhone no acerque la pantalla al tocarla.
 */
function LanguageSelect() {
  const { t } = useTranslation();
  const current = currentLocale();
  return (
    <div className="language">
      <GlobeIcon className="size-4 text-muted" />
      <span aria-hidden="true">{LANGUAGE_NAMES[current]}</span>
      <ChevronIcon className="size-4 text-muted" />
      <select
        id="language"
        aria-label={t('common.language')}
        value={current}
        onChange={(event) => void localePreference.choose(event.target.value as Locale)}
        className="language-list"
      >
        {LOCALES.map((locale) => (
          <option key={locale} value={locale} lang={locale}>
            {LANGUAGE_NAMES[locale]}
          </option>
        ))}
      </select>
    </div>
  );
}

/** Con la letra muy grande no caben en un renglón: el idioma baja al siguiente. */
export function AppHeader() {
  const { t } = useTranslation();
  return (
    <header className="relative z-1 flex w-full flex-wrap items-center justify-between px-4 py-1.5 md:h-20 md:px-8 lg:px-12">
      <Link
        to="/"
        translate="no"
        aria-label={t('common.home')}
        className="inline-flex min-h-11 items-center rounded"
      >
        <img src={logo} alt="" width="102" height="18" className="h-4.5 w-auto" />
      </Link>
      <LanguageSelect />
    </header>
  );
}
