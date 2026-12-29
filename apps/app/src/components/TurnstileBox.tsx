import { useTranslation } from 'react-i18next';
import { ShieldIcon, SpinnerIcon } from './icons.tsx';
import type { TurnstileControl } from '../lib/use-turnstile.ts';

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
      <p
        role="status"
        className={`flex items-center gap-1.5 wrap-anywhere ${status === 'failed' ? 'text-danger' : 'text-muted'}`}
      >
        {status === 'loading' ? (
          <SpinnerIcon className="size-4 shrink-0 motion-safe:animate-spin" />
        ) : null}
        {status === 'ready' ? <ShieldIcon className="pop size-4 shrink-0 text-success" /> : null}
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
