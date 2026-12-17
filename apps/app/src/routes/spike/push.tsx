// Spike T-04, prueba 33: suscribirse a Web Push y pedir un aviso a la Edge Function. Se borra al cerrar la prueba.
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';

const SUPABASE = import.meta.env['VITE_SUPABASE_URL'] as string;
const VAPID = import.meta.env['VITE_VAPID_PUBLIC_KEY'] as string;
const TOKEN = import.meta.env['VITE_SPIKE_PUSH_TOKEN'] as string;

const toBytes = (s: string) =>
  Uint8Array.from(
    atob(s.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - (s.length % 4)) % 4)),
    (c) => c.charCodeAt(0),
  );

function SpikePush() {
  const [log, setLog] = useState<string[]>([]);
  const add = (line: string) => {
    setLog((l) => [...l, line]);
  };

  const run = async () => {
    try {
      const permission = await Notification.requestPermission();
      add(`permiso: ${permission}`);
      if (permission !== 'granted') return;
      const reg = await navigator.serviceWorker.ready;
      const sub =
        (await reg.pushManager.getSubscription()) ??
        (await reg.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: toBytes(VAPID),
        }));
      add(`suscripción: ${new URL(sub.endpoint).host}`);
      const res = await fetch(`${SUPABASE}/functions/v1/spike-push`, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-spike-token': TOKEN },
        body: JSON.stringify({
          subscription: sub.toJSON(),
          message: `Prueba 33 · ${new Date().toLocaleTimeString('es-BO')}`,
        }),
      });
      add(`servidor: ${String(res.status)} ${await res.text()}`);
    } catch (e) {
      add(`error: ${String(e)}`);
    }
  };

  return (
    <main className="p-4 font-sans text-lg">
      <h1>Prueba de avisos</h1>
      <button type="button" className="my-3 block border p-3" onClick={() => void run()}>
        activar avisos y enviar uno
      </button>
      <pre data-testid="log" className="text-sm whitespace-pre-wrap">
        {log.join('\n')}
      </pre>
    </main>
  );
}

export const Route = createFileRoute('/spike/push')({ component: SpikePush });
