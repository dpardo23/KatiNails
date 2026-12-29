import type { TFunction } from 'i18next';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { FormNotice } from '../../components/FormNotice.tsx';
import { retryText } from '../../lib/retry-text.ts';
import type { Notice } from './use-recovery.ts';

const SIMPLE_MESSAGES = {
  captcha_failed: 'errors.loginCaptchaFailed',
  captcha_unavailable: 'errors.captchaUnavailable',
  unreachable: 'errors.unreachable',
  passwords_cleared: 'errors.passwordsCleared',
} as const;

const FAILED = {
  request: { withCode: 'errors.sendCodeFailed', plain: 'errors.sendCodeFailedNoCode' },
  resend: { withCode: 'errors.resendFailed', plain: 'errors.resendFailedNoCode' },
  confirm: { withCode: 'errors.recoverFailed', plain: 'errors.recoverFailedNoCode' },
} as const;

function describe(notice: Notice, t: TFunction): string[] {
  switch (notice.kind) {
    case 'rate_limited':
      return [retryText(t, notice.seconds), t('errors.rateLimitedReason')];
    case 'form_rejected':
      return [t('errors.formRejected', { requestId: notice.requestId })];
    case 'failed': {
      const { withCode, plain } = FAILED[notice.command];
      const { requestId } = notice;
      return [requestId === undefined ? t(plain) : t(withCode, { requestId })];
    }
    default:
      return [t(SIMPLE_MESSAGES[notice.kind])];
  }
}

/** Mensaje junto al botón. Recibe el foco, salvo que la persona esté escribiendo. */
export function RecoverNotice({ notice }: { notice: Notice }) {
  const { t } = useTranslation();
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (notice.kind !== 'passwords_cleared') container.current?.focus();
  }, [notice]);

  return (
    <FormNotice ref={container}>
      {describe(notice, t).map((line) => (
        <p key={line}>{line}</p>
      ))}
    </FormNotice>
  );
}
