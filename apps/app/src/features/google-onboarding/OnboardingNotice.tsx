import type { TFunction } from 'i18next';
import { useEffect, useRef } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { FormNotice } from '../../components/FormNotice.tsx';
import { retryText } from '../../lib/retry-text.ts';
import { LoginButton } from './LoginButton.tsx';
import type { Notice } from './reply.ts';

function describe(notice: Exclude<Notice, { kind: 'email_taken' }>, t: TFunction): string[] {
  switch (notice.kind) {
    case 'form_rejected':
      return [t('errors.formRejected', { requestId: notice.requestId })];
    case 'rate_limited':
      return [retryText(t, notice.seconds), t('errors.rateLimitedReason')];
    case 'unreachable':
      return [t('errors.unreachable')];
    case 'failed':
      return [
        notice.requestId === undefined
          ? t('errors.profileSaveFailedNoCode')
          : t('errors.profileSaveFailed', { requestId: notice.requestId }),
      ];
  }
}

/** Mensaje junto al botón cuando el envío no terminó. Recibe el foco al aparecer. */
export function OnboardingNotice({ notice, onLogin }: { notice: Notice; onLogin: () => void }) {
  const { t } = useTranslation();
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    container.current?.focus();
  }, [notice]);

  return (
    <FormNotice ref={container}>
      {notice.kind === 'email_taken' ? (
        <p>
          <Trans
            i18nKey="errors.emailTaken"
            components={{ login: <LoginButton onClick={onLogin} /> }}
          />
        </p>
      ) : (
        describe(notice, t).map((line) => <p key={line}>{line}</p>)
      )}
    </FormNotice>
  );
}
