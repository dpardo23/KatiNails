import { detectLocale, type Locale } from '@katinails/domain';
import i18next from 'i18next';
import { initReactI18next } from 'react-i18next';
import { pendingOnboarding } from '../lib/onboarding.ts';
import { readStoredSession } from '../lib/session-key.ts';
import { storedAccount } from '../lib/session-role.ts';
import { es, type Translations } from './es.ts';
import { LocalePreference } from './locale-preference.ts';

/** Lo más que la primera vista espera el idioma de la cuenta, desde que se abrió la página (ms). */
const FIRST_VIEW_LIMIT = 1500;

/** El español va en la carga inicial; los demás se descargan solo si se eligen. */
const LOADERS: Record<Locale, () => Promise<Translations>> = {
  es: () => Promise.resolve(es),
  en: async () => (await import('./en.ts')).en,
  pt: async () => (await import('./pt.ts')).pt,
};

let requested: Locale | undefined;

function showLanguage(language: string) {
  document.documentElement.lang = language;
}

/** Idioma visible. */
export function currentLocale(): Locale {
  return detectLocale(i18next.resolvedLanguage);
}

async function show(locale: Locale): Promise<boolean> {
  requested = locale;
  let texts: Translations;
  try {
    texts = await LOADERS[locale]();
  } catch {
    // Sin conexión no se puede descargar: la pantalla sigue en el idioma actual.
    return false;
  }
  // Si mientras tanto eligió otro, gana el último.
  if (requested !== locale) return false;
  i18next.addResourceBundle(locale, 'translation', texts);
  await i18next.changeLanguage(locale);
  return true;
}

export const localePreference = new LocalePreference({
  storage: () => localStorage,
  // Sin perfil, la API no tiene dónde guardarlo: lo elegido queda en el teléfono hasta crearlo.
  accountId: () => (pendingOnboarding() ? undefined : storedAccount(readStoredSession())),
  browserLanguage: () => navigator.language,
  isOnline: () => navigator.onLine,
  show,
  read: async () => {
    try {
      const { readAccountLocale } = await import('../lib/session.ts');
      return await readAccountLocale();
    } catch {
      return undefined;
    } finally {
      // Queda listo para guardar: al elegir solo se descargan los textos.
      import('./locale-api.ts').catch(() => undefined);
    }
  },
  save: async (accountId, locale, key) => {
    try {
      const { saveLocale } = await import('./locale-api.ts');
      return await saveLocale(accountId, locale, key);
    } catch {
      return { kind: 'unsaved', isFinal: false, problem: { kind: 'failed' } };
    }
  },
  giveUp: () =>
    new Promise((resolve) => {
      setTimeout(resolve, FIRST_VIEW_LIMIT - performance.now(), undefined);
    }),
  // Entre pestañas también: dos envíos a la vez con la misma llave darían un error falso.
  inTurn: (task) => navigator.locks.request('katinails.account-locale', task),
});

export async function startI18n(): Promise<void> {
  i18next.on('languageChanged', showLanguage);
  await i18next.use(initReactI18next).init({
    lng: 'es',
    fallbackLng: 'es',
    resources: { es: { translation: es } },
    // React ya escapa el texto.
    interpolation: { prefix: '{', suffix: '}', escapeValue: false },
  });
  const started = localePreference.start();
  // Si la conexión vuelve durante el arranque, se pone al día al terminar: antes se cruzarían.
  addEventListener('online', () => void started.then(() => localePreference.sync()));
  await started;
}
