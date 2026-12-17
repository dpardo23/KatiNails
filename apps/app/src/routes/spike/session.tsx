// Spike T-04, prueba 25: en el APK, inicio de sesión en staging y aviso nativo por FCM. Se borra al cerrar la prueba.
import { PushNotifications } from '@capacitor/push-notifications';
import { createFileRoute } from '@tanstack/react-router';
import { useState } from 'react';

const SUPABASE = import.meta.env['VITE_SUPABASE_URL'] as string;
const KEY = import.meta.env['VITE_SUPABASE_PUBLISHABLE_KEY'] as string;

function SpikeSession() {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [log, setLog] = useState<string[]>([]);
  const add = (line: string) => {
    setLog((l) => [...l, line]);
  };

  const run = async () => {
    try {
      const auth = await fetch(`${SUPABASE}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { apikey: KEY, 'content-type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const session = (await auth.json()) as { access_token?: string; user?: { email?: string } };
      if (!session.access_token) throw new Error(`login ${String(auth.status)}`);
      add(`sesión: ${String(session.user?.email)}`);

      const permission = await PushNotifications.requestPermissions();
      add(`permiso: ${permission.receive}`);
      if (permission.receive !== 'granted') return;
      const token = await new Promise<string>((resolve, reject) => {
        void PushNotifications.addListener('registration', (t) => {
          resolve(t.value);
        });
        void PushNotifications.addListener('registrationError', (e) => {
          reject(new Error(e.error));
        });
        void PushNotifications.register();
      });
      add(`token FCM: …${token.slice(-8)}`);
      const res = await fetch(`${SUPABASE}/functions/v1/spike-fcm`, {
        method: 'POST',
        headers: {
          apikey: KEY,
          authorization: `Bearer ${session.access_token}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify({ token }),
      });
      add(`servidor: ${String(res.status)} ${await res.text()}`);
    } catch (e) {
      add(`error: ${String(e)}`);
    }
  };

  return (
    <main className="p-4 font-sans text-lg">
      <h1>Prueba de sesión y avisos</h1>
      <input
        aria-label="correo"
        className="my-2 block w-full border p-2"
        value={email}
        onChange={(e) => {
          setEmail(e.target.value);
        }}
      />
      <input
        aria-label="contraseña"
        type="password"
        className="my-2 block w-full border p-2"
        value={password}
        onChange={(e) => {
          setPassword(e.target.value);
        }}
      />
      <button type="button" className="my-3 block border p-3" onClick={() => void run()}>
        entrar y pedir un aviso
      </button>
      <pre data-testid="log" className="text-sm whitespace-pre-wrap">
        {log.join('\n')}
      </pre>
    </main>
  );
}

export const Route = createFileRoute('/spike/session')({ component: SpikeSession });
