import { LOCALES, type Locale } from '@katinails/domain';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { changeLocale, currentLocale } from '../i18n/index.ts';

/** Nombre de cada idioma en ese mismo idioma. */
const LANGUAGE_NAMES: Record<Locale, string> = { es: 'Español', en: 'English', pt: 'Português' };

function LanguageSelect() {
  const { t } = useTranslation();
  return (
    <select
      aria-label={t('common.language')}
      value={currentLocale()}
      onChange={(event) => void changeLocale(event.target.value as Locale)}
      className="field field-select w-auto"
    >
      {LOCALES.map((locale) => (
        <option key={locale} value={locale} lang={locale}>
          {LANGUAGE_NAMES[locale]}
        </option>
      ))}
    </select>
  );
}

export function AppHeader() {
  const { t } = useTranslation();
  return (
    <header className="flex w-full items-center justify-between px-4 py-1.5 md:px-8 lg:h-20 lg:px-12">
      <Link
        to="/"
        translate="no"
        aria-label={t('common.home')}
        className="inline-flex min-h-11 items-center rounded text-lg font-semibold tracking-title text-brand lg:text-xl"
      >
        Katinails
      </Link>
      <LanguageSelect />
    </header>
  );
}
