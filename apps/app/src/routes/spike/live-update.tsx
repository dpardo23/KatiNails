// Spike T-04, prueba 29: actualizaciones en vivo firmadas. Se borra al cerrar la prueba.
import { LiveUpdate } from '@capawesome/capacitor-live-update';
import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useState } from 'react';

const SERVER = import.meta.env['VITE_R2_PUBLIC_URL'] as string | undefined;
const LABEL = (import.meta.env['VITE_BUNDLE_LABEL'] as string | undefined) ?? 'incluido en el APK';

interface Entry {
  bundleId: string;
  url: string;
  checksum?: string;
  signature?: string;
}

function SpikeLiveUpdate() {
  const [log, setLog] = useState<string[]>([]);
  const add = (line: string) => {
    setLog((l) => [...l, line]);
  };

  useEffect(() => {
    void LiveUpdate.getCurrentBundle().then((b) => {
      add(`paquete actual: ${b.bundleId ?? 'incluido'}`);
    });
  }, []);

  const tryBundle = async (name: string) => {
    try {
      const entries = (await (await fetch(`${String(SERVER)}/manifest.json`)).json()) as Record<
        string,
        Entry
      >;
      const entry = entries[name];
      if (!entry) throw new Error(`no existe ${name}`);
      add(`${name}: descargando`);
      await LiveUpdate.downloadBundle(entry);
      add(`${name}: descargado y aceptado`);
      await LiveUpdate.setNextBundle({ bundleId: entry.bundleId });
      await LiveUpdate.reload();
    } catch (e) {
      add(`${name}: RECHAZADO · ${String(e)}`);
    }
  };

  return (
    <main className="p-4 font-sans">
      <h1 data-testid="label">versión: {LABEL}</h1>
      {['firmado', 'sin-firma', 'firma-mala', 'roto'].map((name) => (
        <button
          key={name}
          type="button"
          className="my-2 block border p-2"
          onClick={() => void tryBundle(name)}
        >
          {name}
        </button>
      ))}
      <button
        type="button"
        className="my-2 block border p-2"
        onClick={() => void LiveUpdate.reset().then(() => LiveUpdate.reload())}
      >
        volver al incluido
      </button>
      <pre data-testid="log" className="text-xs whitespace-pre-wrap">
        {log.join('\n')}
      </pre>
    </main>
  );
}

export const Route = createFileRoute('/spike/live-update')({ component: SpikeLiveUpdate });
