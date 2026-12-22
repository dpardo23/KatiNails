import type { Locale } from '@katinails/domain';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { es, type Translations } from './es.ts';
import { pickLocale } from './locale.ts';

const STORAGE_KEY = 'katinails.locale';

/** Idiomas con textos. El selector y la detección solo ofrecen estos. */
const TRANSLATIONS: Partial<Record<Locale, Translations>> = { es };
export const AVAILABLE_LOCALES = Object.keys(TRANSLATIONS) as Locale[];

function savedLocale(): string | null {
  try {
    return localStorage.getItem(STORAGE_KEY);
  } catch {
    return null;
  }
}

function showLanguage(language: string) {
  document.documentElement.lang = language;
}

/** Idioma visible. */
export function currentLocale(): Locale {
  return pickLocale([i18next.resolvedLanguage], AVAILABLE_LOCALES);
}

export async function changeLocale(locale: Locale): Promise<void> {
  await i18next.changeLanguage(locale);
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // Sin almacenamiento, el idioma dura hasta cerrar la página.
  }
}

export async function startI18n(): Promise<void> {
  i18next.on('languageChanged', showLanguage);
  await i18next.use(initReactI18next).init({
    lng: pickLocale([savedLocale(), ...navigator.languages], AVAILABLE_LOCALES),
    fallbackLng: 'es',
    resources: Object.fromEntries(
      Object.entries(TRANSLATIONS).map(([locale, translation]) => [locale, { translation }]),
    ),
    // React ya escapa el texto.
    interpolation: { prefix: '{', suffix: '}', escapeValue: false },
  });
}
