import { Brush } from '../../components/Brush.tsx';

/** Trazo de esmalte bajo el título, el mismo pincel del registro. Se pinta al llegar y en cada reintento. */
export function PolishStroke() {
  const move = 'progress-move translate-x-full starting:translate-x-0';
  return (
    <div aria-hidden="true" className="relative h-12 w-28">
      <div className="absolute inset-x-0 bottom-2 h-1.5 overflow-hidden rounded-full">
        <div className={`${move} progress-polish rounded-full`}>
          <span className="progress-shine" />
        </div>
      </div>
      <div className={`${move} pointer-events-none`}>
        <span className="absolute -right-3 bottom-2.5">
          <span className="progress-brush">
            <Brush />
          </span>
        </span>
      </div>
    </div>
  );
}
