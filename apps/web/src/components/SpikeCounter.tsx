// Spike T-04, prueba 24: isla de React que solo responde si se hidrató.
import { useState } from 'react';

export default function SpikeCounter() {
  const [count, setCount] = useState(0);
  return (
    <button
      type="button"
      data-testid="counter"
      onClick={() => {
        setCount((c) => c + 1);
      }}
    >
      {`clics: ${String(count)}`}
    </button>
  );
}
