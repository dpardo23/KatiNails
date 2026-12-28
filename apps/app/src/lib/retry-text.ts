import type { TFunction } from 'i18next';

/** Cuenta que baja en pantalla: el último minuto va en segundos. */
export const countdownText = (t: TFunction, seconds: number): string =>
  seconds < 60
    ? t('errors.rateLimitedSeconds', { seconds: String(seconds) })
    : retryText(t, seconds);

/** Texto de `rate_limited`: la espera en minutos o, si pasa de 60, en horas. */
export function retryText(t: TFunction, seconds = 60): string {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  return minutes > 60
    ? t('errors.rateLimitedHours', { hours: String(Math.ceil(minutes / 60)) })
    : t('errors.rateLimited', { minutes: String(minutes) });
}
