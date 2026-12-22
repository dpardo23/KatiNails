import type { Locale } from '@katinails/domain';
import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { AVAILABLE_LOCALES, changeLocale, currentLocale } from '../i18n/index.ts';

/** Nombre de cada idioma en ese mismo idioma. */
const LANGUAGE_NAMES: Record<Locale, string> = { es: 'Español', en: 'English', pt: 'Português' };

function LanguageSelect() {
  const { t } = useTranslation();
  if (AVAILABLE_LOCALES.length < 2) return null;
  return (
    <select
      aria-label={t('common.language')}
      value={currentLocale()}
      onChange={(event) => void changeLocale(event.target.value as Locale)}
      className="field field-select w-auto"
    >
      {AVAILABLE_LOCALES.map((locale) => (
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
    <header className="mx-auto flex w-full max-w-md items-center justify-between px-4 py-2">
      <Link
        to="/"
        translate="no"
        aria-label={t('common.home')}
        className="inline-flex min-h-11 items-center rounded font-display text-xl font-semibold text-brand"
      >
        Katinails
      </Link>
      <LanguageSelect />
    </header>
  );
}
