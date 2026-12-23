import { useTranslation } from 'react-i18next';
import type { TurnstileControl } from './use-turnstile.ts';

const MESSAGES = {
  loading: 'register.captchaLoading',
  ready: 'register.captchaReady',
  interactive: undefined,
  failed: 'register.captchaFailed',
} as const;

/** Lugar de Turnstile. Su alto está reservado: el formulario no se mueve cuando carga. */
export function TurnstileBox({ containerRef, status, retry }: TurnstileControl) {
  const { t } = useTranslation();
  const message = MESSAGES[status];
  return (
    <div data-testid="turnstile" className="min-h-20 text-hint">
      <div ref={containerRef} />
      <p role="status" className={status === 'failed' ? 'text-danger' : 'text-muted'}>
        {message ? t(message) : null}
      </p>
      {status === 'failed' ? (
        <button type="button" onClick={retry} className="link text-body">
          {t('register.captchaRetry')}
        </button>
      ) : null}
    </div>
  );
}
