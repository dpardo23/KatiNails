import { useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { localePreference } from '../i18n/index.ts';
import { retryText } from '../lib/retry-text.ts';
import { AlertIcon, SpinnerIcon } from './icons.tsx';

type Problem = NonNullable<ReturnType<typeof localePreference.problem>>;

function LocaleAlert({ problem }: { problem: Problem }) {
  const { t } = useTranslation();
  const [isRetrying, setIsRetrying] = useState(false);
  const container = useRef<HTMLDivElement>(null);

  // Al guardar, el aviso se va con su botón: si tenía el foco, pasa al selector.
  useLayoutEffect(() => {
    const notice = container.current;
    return () => {
      if (notice?.contains(document.activeElement)) document.getElementById('language')?.focus();
    };
  }, []);

  function describe(): string {
    if (problem.kind === 'rate_limited') {
      return `${t('errors.localeNotSaved')} ${retryText(t, problem.seconds)}`;
    }
    return problem.requestId === undefined
      ? t('errors.localeSaveFailedNoCode')
      : t('errors.localeSaveFailed', { requestId: problem.requestId });
  }

  async function retry() {
    if (isRetrying) return;
    setIsRetrying(true);
    await localePreference.save();
    setIsRetrying(false);
  }

  return (
    <div
      ref={container}
      role="alert"
      className="notice enter relative z-1 mx-4 mt-2 flex max-w-2xl gap-2 md:mx-8 lg:mx-12"
    >
      <AlertIcon className="icon-line text-danger" />
      <div className="min-w-0 flex-1 md:flex md:items-center md:gap-4">
        {/* La clave cambia el elemento: así el lector de pantalla repite un error igual. */}
        <p key={problem.id} className="min-w-0 flex-1 wrap-anywhere">
          {describe()}
        </p>
        <button
          type="button"
          aria-busy={isRetrying}
          onClick={() => void retry()}
          className="link relative -mb-2 shrink-0 md:mb-0"
        >
          {isRetrying ? (
            <SpinnerIcon className="absolute inset-0 m-auto size-5 motion-safe:animate-spin" />
          ) : null}
          <span className={isRetrying ? 'opacity-0' : ''}>{t('common.tryAgain')}</span>
        </button>
      </div>
    </div>
  );
}

/** Aviso de que el idioma no se guardó en la cuenta. La pantalla sigue en el idioma elegido. */
export function LocaleNotice() {
  const problem = useSyncExternalStore(localePreference.subscribe, localePreference.problem);
  return problem ? <LocaleAlert problem={problem} /> : null;
}
