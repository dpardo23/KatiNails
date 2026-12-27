/** Pincel de esmalte: tapa, aro dorado y cerdas. La punta queda abajo, en el centro. */
export function Brush() {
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
