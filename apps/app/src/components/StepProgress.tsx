import { Brush } from './Brush.tsx';
import { CheckIcon } from './icons.tsx';

interface Props {
  /** Dice en qué paso está. */
  label: string;
  /** Nombre de cada paso, en orden. */
  names: readonly string[];
  /** Paso a la vista, desde 0. */
  current: number;
}

/** El primer nombre y el último se alinean con los bordes; los demás van centrados. */
function alignOf(index: number, last: number): string {
  if (index === 0) return 'left-0 -ml-2';
  return index === last ? 'right-0 -mr-2' : 'left-1/2 -translate-x-1/2';
}

/** Una sola línea que un pincel de esmalte pinta de un paso al otro. */
export function StepProgress({ label, names, current }: Props) {
  const last = names.length - 1;
  const placeOf = (index: number) => `${String((index / last) * 100)}%`;
  /** Hasta dónde llega el esmalte. */
  const reach = { translate: placeOf(current) };
  return (
    <div className="relative mx-2 h-23">
      <div className="absolute inset-x-0 top-14 h-1.5 -translate-y-1/2 overflow-hidden rounded-full bg-line-soft">
        <div className="progress-move progress-polish" style={reach}>
          <span key={current} className="progress-shine" />
        </div>
      </div>
      <ol className="absolute inset-0" aria-label={label}>
        {names.map((name, index) => (
          <li
            key={name}
            aria-current={index === current ? 'step' : undefined}
            data-reached={index <= current}
            style={{ left: placeOf(index) }}
            className="group absolute top-14 text-hint text-muted aria-[current=step]:font-semibold aria-[current=step]:text-ink"
          >
            <span className="progress-stop">
              {index < current ? <CheckIcon className="pop size-3 stroke-3" /> : null}
            </span>
            <span className={`absolute top-4 whitespace-nowrap ${alignOf(index, last)}`}>
              {name}
            </span>
          </li>
        ))}
      </ol>
      <div className="progress-move pointer-events-none" style={reach}>
        <span data-testid="progress-tip" className="absolute top-0.5 -right-3">
          <span key={current} className="progress-brush">
            <Brush />
          </span>
        </span>
      </div>
    </div>
  );
}
