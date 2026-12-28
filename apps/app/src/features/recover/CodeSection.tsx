import type { TFunction } from 'i18next';
import { useTranslation } from 'react-i18next';
import { CodeField } from '../../components/CodeField.tsx';
import { ErrorReveal } from '../../components/ErrorReveal.tsx';
import { SpinnerIcon } from '../../components/icons.tsx';
import { keepFocus } from '../../lib/keep-focus.ts';
import { useOnline } from '../../lib/use-online.ts';
import { useResendWait } from '../../lib/use-resend-wait.ts';
import type { Recovery } from './use-recovery.ts';

const ERROR_ID = 'code-error';

function errorText({ codeProblem, isShown }: Recovery, t: TFunction): string | undefined {
  if (codeProblem?.kind === 'code_invalid') {
    return t('errors.codeInvalid', { count: codeProblem.attemptsLeft });
  }
  if (codeProblem) return t('errors.codeUnusable');
  return isShown('code') ? t('errors.codeIncomplete') : undefined;
}

interface Props {
  recovery: Recovery;
  /** Id del texto que dice a dónde se envió. */
  sentId: string;
}

/** El código del correo y el botón para pedir otro. */
export function CodeSection({ recovery, sentId }: Props) {
  const { t } = useTranslation();
  const isOnline = useOnline();
  const wait = useResendWait('recovery');
  const { values, sending, write, resend } = recovery;
  const error = errorText(recovery, t);
  const isResending = sending === 'request';
  return (
    <div>
      <label htmlFor="code" className="mb-1.5 inline-block font-medium">
        {t('recover.code')}
      </label>
      <CodeField
        label={t('recover.code')}
        code={values.code}
        onWrite={(text) => {
          write('code', text);
        }}
        isInvalid={error !== undefined}
        describedBy={`${sentId} ${ERROR_ID}`}
      />
      <ErrorReveal id={ERROR_ID} message={error ? { key: error, content: error } : undefined} />
      <button
        type="button"
        onMouseDown={keepFocus}
        onClick={resend}
        disabled={sending !== undefined || !isOnline || wait > 0}
        className="link relative mt-1 text-left disabled:cursor-not-allowed disabled:text-muted"
      >
        {/* Encima del texto, que sigue ocupando su lugar: el botón no cambia de tamaño. */}
        {isResending ? (
          <SpinnerIcon className="absolute inset-0 m-auto size-5 motion-safe:animate-spin" />
        ) : null}
        <span className={isResending ? 'opacity-0' : ''}>
          {wait > 0 ? t('recover.resendIn', { seconds: wait }) : t('recover.resend')}
        </span>
      </button>
      {/* La cuenta cambia cada segundo: al lector de pantalla solo se le dice cuándo empieza y cuándo
          termina. */}
      <p role="status" className="sr-only">
        {t(wait > 0 ? 'verifyEmail.resendWaiting' : 'verifyEmail.resendReady')}
      </p>
    </div>
  );
}
