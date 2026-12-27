import { type Locale, LOCALES } from './registration.ts';

function findLocale(value: string | null | undefined): Locale | undefined {
  return LOCALES.find((locale) => locale === value);
}

/** Idioma según el navegador; español si no es uno de los tres (RF-GEN-005, regla 2). */
export function detectLocale(browserLanguage: string | undefined): Locale {
  return findLocale(browserLanguage?.toLowerCase().split('-')[0]) ?? 'es';
}

/**
 * Con sesión, `accountLocale` es obligatorio: si la cuenta todavía no se leyó, quien llama
 * espera o decide qué mostrar. Aquí nunca se toma como español.
 */
export type LocaleSource =
  { accountLocale: Locale } | { savedLocale: string | null; browserLanguage: string | undefined };

/** Con sesión, solo la cuenta; sin ella, lo guardado en el teléfono y después el navegador. */
export function chooseLocale(source: LocaleSource): Locale {
  if ('accountLocale' in source) return source.accountLocale;
  return findLocale(source.savedLocale) ?? detectLocale(source.browserLanguage);
}

/** Hora del salón en 24 h; la zona nunca cambia (RNF-BD-001, regla 5). */
export function formatTime(instant: Date, locale: Locale): string {
  return new Intl.DateTimeFormat(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
    timeZone: 'America/La_Paz',
  }).format(instant);
}
