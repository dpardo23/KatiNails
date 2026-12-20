// Spike T-08, prueba 5b: huella sin PIN de respaldo y datos cifrados en el teléfono. No se fusiona.
import { AccessControl, NativeBiometric } from '@capgo/capacitor-native-biometric';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';

const KEY = 'spike.session';

function errorText(e: unknown): string {
  const err = e as { code?: string | number; message?: string };
  return `ERROR código ${String(err.code)}: ${String(err.message)}`;
}

function SpikeHuella() {
  const [log, setLog] = useState<string[]>([]);
  const add = (line: string) => {
    setLog((l) => [...l, `${new Date().toLocaleTimeString()} ${line}`]);
  };
  const step = (name: string, action: () => Promise<string>) => () => {
    void action().then(
      (result) => {
        add(`${name}: ${result}`);
      },
      (e: unknown) => {
        add(`${name}: ${errorText(e)}`);
      },
    );
  };

  const actions: [string, () => Promise<string>][] = [
    [
      '1 · ¿Hay huella?',
      async () => JSON.stringify(await NativeBiometric.isAvailable({ useFallback: false })),
    ],
    [
      '2 · Guardar dato con huella',
      async () => {
        await NativeBiometric.setData({
          key: KEY,
          value: `sesión de prueba ${new Date().toISOString()}`,
          accessControl: AccessControl.BIOMETRY_CURRENT_SET,
          title: 'Proteger la sesión',
        });
        return 'guardado';
      },
    ],
    [
      '3 · Leer con huella',
      async () =>
        (
          await NativeBiometric.getSecureData({
            key: KEY,
            title: 'Entrar a Katinails',
            subtitle: 'Solo huella, sin PIN',
            negativeButtonText: 'Cancelar',
          })
        ).value,
    ],
    [
      '4 · Leer SIN huella (debe fallar)',
      async () => (await NativeBiometric.getData({ key: KEY })).value,
    ],
    [
      '5 · ¿Está guardado?',
      async () => JSON.stringify(await NativeBiometric.isDataSaved({ key: KEY })),
    ],
    [
      '6 · Borrar',
      async () => {
        await NativeBiometric.deleteData({ key: KEY });
        return 'borrado';
      },
    ],
  ];

  return (
    <main className="p-4 font-sans">
      <h1 className="text-lg">Spike T-08 · Huella</h1>
      <div className="my-4 flex flex-col gap-2">
        {actions.map(([name, action]) => (
          <button
            key={name}
            type="button"
            className="rounded border p-3 text-left"
            onClick={step(name, action)}
          >
            {name}
          </button>
        ))}
      </div>
      <pre data-testid="log" className="text-xs whitespace-pre-wrap">
        {log.join('\n')}
      </pre>
    </main>
  );
}

export const Route = createFileRoute('/spike/huella')({ component: SpikeHuella });
