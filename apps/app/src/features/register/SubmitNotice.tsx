import type { TFunction } from 'i18next';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { AlertIcon } from '../../components/icons.tsx';
import type { Notice } from './notice.ts';

const SIMPLE_MESSAGES = {
  captcha_failed: 'errors.captchaFailed',
  captcha_unavailable: 'errors.captchaUnavailable',
  request_in_progress: 'errors.requestInProgress',
  request_changed: 'errors.requestChanged',
  unreachable: 'errors.unreachable',
  session_failed: 'errors.sessionFailed',
} as const;

function describe(notice: Notice, t: TFunction): string[] {
  switch (notice.kind) {
    case 'rate_limited':
      return [
        t('errors.rateLimited', { minutes: String(notice.minutes) }),
        t('errors.rateLimitedReason'),
      ];
    case 'failed':
      return [
        notice.requestId === undefined
          ? t('errors.registerFailedNoCode')
          : t('errors.registerFailed', { requestId: notice.requestId }),
        t('errors.passwordsCleared'),
      ];
    case 'form_rejected':
      return [t('errors.formRejected', { requestId: notice.requestId })];
    default:
      return [t(SIMPLE_MESSAGES[notice.kind])];
  }
}

/** Mensaje junto al botón cuando el envío no terminó. Recibe el foco al aparecer. */
export function SubmitNotice({ notice, hasFocus }: { notice: Notice; hasFocus: boolean }) {
  const { t } = useTranslation();
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (hasFocus) container.current?.focus();
  }, [notice, hasFocus]);

  return (
    <div ref={container} role="alert" tabIndex={-1} className="notice flex gap-2">
      <AlertIcon className="mt-0.5 size-5 shrink-0 text-danger" />
      <div className="min-w-0 space-y-1 wrap-anywhere">
        {describe(notice, t).map((line) => (
          <p key={line}>{line}</p>
        ))}
      </div>
    </div>
  );
}
