import type { TFunction } from 'i18next';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { FormNotice } from '../../components/FormNotice.tsx';
import { retryText } from '../../lib/retry-text.ts';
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
      return [retryText(t, notice.seconds), t('errors.rateLimitedReason')];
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
export function SubmitNotice({ notice }: { notice: Notice }) {
  const { t } = useTranslation();
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    container.current?.focus();
  }, [notice]);

  return (
    <FormNotice ref={container}>
      {describe(notice, t).map((line) => (
        <p key={line}>{line}</p>
      ))}
    </FormNotice>
  );
}
