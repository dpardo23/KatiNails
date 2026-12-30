import type { ApiError } from '@katinails/contracts';
import type { TFunction } from 'i18next';
import { startWait, type Wait } from './wait.ts';

/** Mensaje de un envío que no terminó. */
export type Notice =
  | { kind: 'rate_limited'; wait: Wait }
  | { kind: 'failed'; requestId?: string }
  | { kind: 'google_failed'; requestId?: string }
  | { kind: 'form_rejected'; requestId: string }
  | {
      kind:
        | 'invalid_credentials'
        | 'captcha_failed'
        | 'captcha_unavailable'
        | 'google_unverified'
        | 'google_forbidden'
        | 'unreachable';
    };

const SIMPLE_MESSAGES = {
  invalid_credentials: 'errors.invalidCredentials',
  captcha_failed: 'errors.loginCaptchaFailed',
  captcha_unavailable: 'errors.captchaUnavailable',
  google_unverified: 'google.unverifiedEmail',
  google_forbidden: 'google.forbidden',
  unreachable: 'errors.unreachable',
} as const;

/** Mensaje de un rechazo de la API. Un código inesperado es una falla. */
export function noticeOf({ error, request_id: requestId, retryAfter = 60 }: ApiError): Notice {
  switch (error) {
    case 'rate_limited':
      return { kind: error, wait: startWait(retryAfter) };
    case 'invalid_credentials':
    case 'captcha_failed':
      return { kind: error };
    case 'validation_failed':
      return { kind: 'form_rejected', requestId };
    default:
      return { kind: 'failed', requestId };
  }
}

/** Mensaje de un rechazo al entrar con Google. */
export function googleNoticeOf(rejection: ApiError): Notice {
  switch (rejection.error) {
    case 'rate_limited':
      return noticeOf(rejection);
    case 'google_email_unverified':
      return { kind: 'google_unverified' };
    case 'forbidden':
      return { kind: 'google_forbidden' };
    default:
      return { kind: 'google_failed', requestId: rejection.request_id };
  }
}

/** Texto de los avisos sin cuenta. */
export function noticeText(notice: Exclude<Notice, { kind: 'rate_limited' }>, t: TFunction) {
  switch (notice.kind) {
    case 'failed':
      return notice.requestId === undefined
        ? t('errors.loginFailedNoCode')
        : t('errors.loginFailed', { requestId: notice.requestId });
    case 'google_failed':
      return notice.requestId === undefined
        ? t('errors.googleFailedNoCode')
        : t('errors.googleFailed', { requestId: notice.requestId });
    case 'form_rejected':
      return t('errors.formRejected', { requestId: notice.requestId });
    default:
      return t(SIMPLE_MESSAGES[notice.kind]);
  }
}
