import { useTranslation } from 'react-i18next';
import { type Step, STEPS } from './steps.ts';

const LABELS = {
  name: 'register.stepName',
  email: 'register.stepEmail',
  password: 'register.stepPassword',
  finish: 'register.stepFinish',
} as const satisfies Record<Step, string>;

/** Hasta dónde llega la línea en cada paso: el final de su nombre en la rejilla de abajo. */
const REACH = {
  name: 'translate-x-[22.73%]',
  email: 'translate-x-[45.45%]',
  password: 'translate-x-[77.27%]',
  finish: 'translate-x-full',
} as const satisfies Record<Step, string>;

/** Una sola línea que avanza con cada paso. La punta late al llegar. */
export function StepProgress({ step }: { step: Step }) {
  const { t } = useTranslation();
  const current = STEPS.indexOf(step);
  return (
    <div>
      <div aria-hidden="true" className="relative mr-1.5 h-1 rounded-full bg-line-soft">
        <div className="absolute inset-0 overflow-hidden rounded-full">
          <div className={`progress-move bg-brand ${REACH[step]}`} />
        </div>
        <div data-testid="progress-tip" className={`progress-move ${REACH[step]}`}>
          <span className="absolute top-1/2 -right-1.5 size-3 -translate-y-1/2 rounded-full bg-brand">
            <span key={step} className="progress-pulse" />
          </span>
        </div>
      </div>
      <ol
        aria-label={t('register.progress', { current: current + 1, total: STEPS.length })}
        className="mt-3 grid grid-cols-[1fr_1fr_1.4fr_1fr] text-hint text-muted"
      >
        {STEPS.map((name, index) => (
          <li
            key={name}
            aria-current={index === current ? 'step' : undefined}
            className="transition-colors duration-(--duration-base) aria-[current=step]:font-semibold aria-[current=step]:text-ink"
          >
            {t(LABELS[name])}
          </li>
        ))}
      </ol>
    </div>
  );
}
