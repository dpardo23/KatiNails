import type { TFunction } from 'i18next';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { FormNotice } from '../../components/FormNotice.tsx';
import { retryText } from '../../lib/retry-text.ts';
import type { Notice } from './reply.ts';

export type LegalProblem = Notice | { kind: 'not_loaded' };

function describe(problem: LegalProblem, t: TFunction): string {
  switch (problem.kind) {
    case 'not_loaded':
      return t('errors.legalLoadFailed');
    case 'outdated':
      return t('legalUpdate.outdated');
    case 'rate_limited':
      return retryText(t, problem.seconds);
    case 'failed':
      return problem.requestId === undefined
        ? t('errors.legalAcceptFailedNoCode')
        : t('errors.legalAcceptFailed', { requestId: problem.requestId });
  }
}

/** Por qué todavía no se puede seguir. Recibe el foco al aparecer. */
export function LegalNotice({ problem }: { problem: LegalProblem }) {
  const { t } = useTranslation();
  const container = useRef<HTMLDivElement>(null);

  useEffect(() => {
    container.current?.focus();
  }, []);

  return (
    <FormNotice ref={container}>
      <p>{describe(problem, t)}</p>
    </FormNotice>
  );
}
