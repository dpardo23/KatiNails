import type { Locale } from '@katinails/domain';

const DEFAULT_LOCALE: Locale = 'es';

/** Primer idioma de la persona que la app tiene cargado; si no hay ninguno, español. */
export function pickLocale(
  preferred: readonly (string | null | undefined)[],
  available: readonly Locale[],
): Locale {
  for (const tag of preferred) {
    const language = tag?.toLowerCase().split('-')[0];
    const match = available.find((locale) => locale === language);
    if (match) return match;
  }
  return DEFAULT_LOCALE;
}
