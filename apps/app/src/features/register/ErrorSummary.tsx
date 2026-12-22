import { useEffect, useRef } from 'react';
import { useFormContext } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { AlertIcon } from '../../components/icons.tsx';
import { FIELD_NAMES, type RegisterFormValues } from './form-values.ts';
import { FIELD_LABELS, plainText, problemMessage } from './messages.ts';
import type { FieldProblems } from './resolver.ts';

/** Resumen de los errores del último envío. Recibe el foco al aparecer. */
export function ErrorSummary({ problems }: { problems: FieldProblems }) {
  const { t } = useTranslation();
  const { setFocus } = useFormContext<RegisterFormValues>();
  const container = useRef<HTMLElement>(null);

  useEffect(() => {
    container.current?.focus();
  }, [problems]);

  return (
    <section
      ref={container}
      tabIndex={-1}
      aria-labelledby="summary-title"
      className="notice mb-8 scroll-mt-20"
    >
      <h2 id="summary-title" className="flex items-center gap-2 font-semibold text-danger">
        <AlertIcon className="size-5 shrink-0" />
        {t('errors.summaryTitle')}
      </h2>
      <ul className="mt-1">
        {FIELD_NAMES.map((name) => {
          const problem = problems[name];
          if (!problem) return null;
          return (
            <li key={name}>
              <a
                href={`#${name}`}
                className="link w-full"
                onClick={(event) => {
                  event.preventDefault();
                  setFocus(name);
                }}
              >
                {t('errors.summaryItem', {
                  field: t(FIELD_LABELS[name]),
                  problem: plainText(t(problemMessage(problem))),
                })}
              </a>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
