import { useTranslation } from 'react-i18next';
import { CheckIcon } from '../../components/icons.tsx';
import { type Step, STEPS } from './steps.ts';

const LABELS = {
  name: 'register.stepName',
  email: 'register.stepEmail',
  password: 'register.stepPassword',
  finish: 'register.stepFinish',
} as const satisfies Record<Step, string>;

/** Lugar de cada paso en la línea, y hasta dónde llega el esmalte. */
const PLACE = {
  name: { left: 'left-0', reach: 'translate-x-0', label: 'left-0 -ml-2' },
  email: { left: 'left-1/3', reach: 'translate-x-1/3', label: 'left-1/2 -translate-x-1/2' },
  password: { left: 'left-2/3', reach: 'translate-x-2/3', label: 'left-1/2 -translate-x-1/2' },
  finish: { left: 'left-full', reach: 'translate-x-full', label: 'right-0 -mr-2' },
} as const satisfies Record<Step, { left: string; reach: string; label: string }>;

/** Pincel de esmalte: tapa, aro dorado y cerdas. La punta toca la línea. */
function Brush() {
  return (
    <svg viewBox="0 0 20 44" className="h-13 w-6" aria-hidden="true">
      <rect x="4.5" width="11" height="21" rx="3.5" className="fill-brand-strong" />
      <rect x="7" y="3" width="1.6" height="14" rx="0.8" className="fill-brand-400" />
      <rect x="5.5" y="21" width="9" height="2.5" rx="0.8" className="fill-gold" />
      <rect x="8.8" y="23.5" width="2.4" height="8" className="fill-neutral-400" />
      <path d="M7.6 31h4.8c.5 5-.6 9.5-2.4 13-1.8-3.5-2.9-8-2.4-13Z" className="fill-brand-600" />
    </svg>
  );
}

/** Una sola línea que un pincel de esmalte pinta de un paso al otro. */
export function StepProgress({ step }: { step: Step }) {
  const { t } = useTranslation();
  const current = STEPS.indexOf(step);
  const { reach } = PLACE[step];
  return (
    <div className="relative mx-2 h-23">
      <div className="absolute inset-x-0 top-14 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-line-soft">
        <div className={`progress-move progress-polish ${reach}`}>
          <span key={step} className="progress-shine" />
        </div>
      </div>
      <ol
        className="absolute inset-0"
        aria-label={t('register.progress', { current: current + 1, total: STEPS.length })}
      >
        {STEPS.map((name, index) => (
          <li
            key={name}
            aria-current={index === current ? 'step' : undefined}
            data-reached={index <= current}
            className={`group absolute top-14 text-hint text-muted aria-[current=step]:font-semibold aria-[current=step]:text-ink ${PLACE[name].left}`}
          >
            <span className="progress-stop">
              {index < current ? <CheckIcon className="pop size-3 stroke-3" /> : null}
            </span>
            <span className={`absolute top-4 whitespace-nowrap ${PLACE[name].label}`}>
              {t(LABELS[name])}
            </span>
          </li>
        ))}
      </ol>
      <div className={`progress-move pointer-events-none ${reach}`}>
        <span data-testid="progress-tip" className="absolute top-0.5 -right-3">
          <span key={step} className="progress-brush">
            <Brush />
          </span>
        </span>
      </div>
    </div>
  );
}
