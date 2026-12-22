import { LOCALES, type Locale } from '@katinails/domain';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { es, type Translations } from './es.ts';
import { pickLocale } from './locale.ts';

const STORAGE_KEY = 'katinails.locale';

/** El español va en la carga inicial; los demás se descargan solo si se eligen. */
const LOADERS: Record<Locale, () => Promise<Translations>> = {
  es: () => Promise.resolve(es),
  en: async () => (await import('./en.ts')).en,
  pt: async () => (await import('./pt.ts')).pt,
};

let requested: Locale | undefined;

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
  return pickLocale([i18next.resolvedLanguage], LOCALES);
}

export async function changeLocale(locale: Locale): Promise<void> {
  requested = locale;
  let texts: Translations;
  try {
    texts = await LOADERS[locale]();
  } catch {
    // Sin conexión no se puede descargar: la pantalla sigue en el idioma actual.
    return;
  }
  // Si mientras tanto eligió otro, gana el último.
  if (requested !== locale) return;
  i18next.addResourceBundle(locale, 'translation', texts);
  await i18next.changeLanguage(locale);
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // Sin almacenamiento, el idioma dura hasta cerrar la página.
  }
}

export async function startI18n(): Promise<void> {
  i18next.on('languageChanged', showLanguage);
  let lng = pickLocale([savedLocale(), ...navigator.languages], LOCALES);
  let texts: Translations;
  try {
    texts = await LOADERS[lng]();
  } catch {
    lng = 'es';
    texts = es;
  }
  await i18next.use(initReactI18next).init({
    lng,
    fallbackLng: 'es',
    resources: { es: { translation: es }, [lng]: { translation: texts } },
    // React ya escapa el texto.
    interpolation: { prefix: '{', suffix: '}', escapeValue: false },
  });
}
