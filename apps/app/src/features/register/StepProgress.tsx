import { useTranslation } from 'react-i18next';
import { CheckIcon } from '../../components/icons.tsx';
import { type Step, STEPS } from './steps.ts';

const LABELS = {
  name: 'register.stepName',
  email: 'register.stepEmail',
  password: 'register.stepPassword',
  finish: 'register.stepFinish',
} as const satisfies Record<Step, string>;

/** Un tramo con su nombre por cada paso; se llena al llegar. El tercero es más ancho por su nombre. */
export function StepProgress({ step }: { step: Step }) {
  const { t } = useTranslation();
  const current = STEPS.indexOf(step);
  return (
    <ol
      aria-label={t('register.progress', { current: current + 1, total: STEPS.length })}
      className="grid grid-cols-[1fr_1fr_1.4fr_1fr] gap-2"
    >
      {STEPS.map((name, index) => (
        <li
          key={name}
          aria-current={index === current ? 'step' : undefined}
          data-reached={index <= current}
          className="group text-hint text-muted aria-[current=step]:font-semibold aria-[current=step]:text-ink"
        >
          <span className="mb-2 block h-1 overflow-hidden rounded-full bg-line-soft">
            <span className="block size-full origin-left scale-x-0 rounded-full bg-brand transition-[scale] duration-(--duration-slow) ease-smooth group-data-[reached=true]:scale-x-100" />
          </span>
          <span className="flex items-center gap-1">
            {t(LABELS[name])}
            {index < current ? (
              <CheckIcon className="pop size-4 shrink-0 text-brand max-sm:hidden" />
            ) : null}
          </span>
        </li>
      ))}
    </ol>
  );
}
