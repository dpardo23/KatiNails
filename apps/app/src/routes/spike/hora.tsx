// Spike T-04, prueba 31: hora del hecho sin conexión, calculada por el servidor. Se borra al cerrar la prueba.
import { registerPlugin } from '@capacitor/core';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';

interface Reading {
  elapsedRealtime: number;
  bootCount: number;
  wallClock: number;
}
const TrustedClock = registerPlugin<{ now: () => Promise<Reading> }>('TrustedClock');
const RECEIVER = import.meta.env['VITE_R2_PUBLIC_URL'] as string | undefined;
const KEY = 'spike-hora';
const fmt = (ms: number) => new Date(ms).toLocaleString('es-BO', { hour12: false });

function SpikeHora() {
  const [openedAt] = useState(() => Date.now());
  const [out, setOut] = useState<string>(() => {
    const saved = localStorage.getItem(KEY);
    return saved ? `acción guardada: ${saved}` : 'sin acción guardada';
  });

  const save = async () => {
    const reading = await TrustedClock.now();
    localStorage.setItem(KEY, JSON.stringify(reading));
    setOut(
      `guardada · hora del teléfono ${fmt(reading.wallClock)} · arranque ${String(reading.bootCount)}`,
    );
  };

  const send = async () => {
    const saved = localStorage.getItem(KEY);
    if (!saved) return;
    const now = await TrustedClock.now();
    const res = await fetch(`${String(RECEIVER)}/hora`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ saved: JSON.parse(saved) as Reading, now }),
    });
    setOut(await res.text());
  };

  return (
    <main className="p-4 font-sans text-lg">
      <h1>Prueba de hora</h1>
      <p className="text-sm">hora del teléfono al abrir: {fmt(openedAt)}</p>
      <button type="button" className="my-3 block border p-3" onClick={() => void save()}>
        1 · guardar acción
      </button>
      <button type="button" className="my-3 block border p-3" onClick={() => void send()}>
        2 · enviar
      </button>
      <pre data-testid="out" className="text-sm whitespace-pre-wrap">
        {out}
      </pre>
    </main>
  );
}

export const Route = createFileRoute('/spike/hora')({ component: SpikeHora });
