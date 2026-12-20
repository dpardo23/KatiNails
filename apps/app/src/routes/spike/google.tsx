// Spike T-08, pruebas 6, 7 y 4b: Google One Tap contra Supabase staging, unión por correo y hook.
// No se fusiona. Muestra qué usuaria devuelve Auth (id, correo, identidades) para comparar.
import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';

const SUPABASE = import.meta.env['VITE_SUPABASE_URL'] as string;
const KEY = import.meta.env['VITE_SUPABASE_PUBLISHABLE_KEY'] as string;
const GOOGLE_CLIENT_ID = import.meta.env['VITE_GOOGLE_CLIENT_ID'] as string;

interface GoogleId {
  initialize: (options: {
    client_id: string;
    nonce: string;
    use_fedcm_for_prompt: boolean;
    callback: (response: { credential: string; select_by: string }) => void;
  }) => void;
  prompt: () => void;
  renderButton: (element: HTMLElement, options: Record<string, string>) => void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
  }
}

interface AuthUser {
  id?: string;
  email?: string;
  app_metadata?: Record<string, unknown>;
  identities?: { provider: string; identity_data?: { email?: string } }[];
}
interface AuthResponse {
  user?: AuthUser;
  error_code?: string;
  msg?: string;
  error_description?: string;
}

function loadScript(src: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    script.src = src;
    script.async = true;
    script.onload = () => {
      resolve();
    };
    script.onerror = () => {
      reject(new Error(`no cargó ${src}`));
    };
    document.head.append(script);
  });
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

function describe(status: number, body: AuthResponse): string {
  if (!body.user) {
    return `Auth ${String(status)}: ${String(body.error_code ?? body.msg ?? body.error_description)}`;
  }
  const identities = (body.user.identities ?? [])
    .map((i) => `${i.provider}(${String(i.identity_data?.email)})`)
    .join(', ');
  return [
    `Auth ${String(status)}`,
    `  id: ${String(body.user.id)}`,
    `  correo: ${String(body.user.email)}`,
    `  identidades: ${identities}`,
    `  app_metadata: ${JSON.stringify(body.user.app_metadata)}`,
  ].join('\n');
}

function SpikeGoogle() {
  const [log, setLog] = useState<string[]>([]);
  const googleRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const add = (line: string) => {
      setLog((l) => [...l, line]);
    };
    const onViolation = (e: SecurityPolicyViolationEvent) => {
      add(`CSP BLOQUEÓ: ${e.violatedDirective} ${e.blockedURI}`);
    };
    document.addEventListener('securitypolicyviolation', onViolation);

    const nonce = crypto.randomUUID();
    void (async () => {
      try {
        await loadScript('https://accounts.google.com/gsi/client');
        const id = window.google?.accounts.id;
        if (!id || !googleRef.current) throw new Error('Google no quedó listo');
        id.initialize({
          client_id: GOOGLE_CLIENT_ID,
          nonce: await sha256Hex(nonce),
          use_fedcm_for_prompt: true,
          callback: (response) => {
            void (async () => {
              add(`Google entregó la credencial (vía: ${response.select_by})`);
              const res = await fetch(`${SUPABASE}/auth/v1/token?grant_type=id_token`, {
                method: 'POST',
                headers: { apikey: KEY, 'content-type': 'application/json' },
                body: JSON.stringify({ provider: 'google', id_token: response.credential, nonce }),
              });
              add(describe(res.status, (await res.json()) as AuthResponse));
            })();
          },
        });
        id.renderButton(googleRef.current, { theme: 'outline', size: 'large' });
        id.prompt();
        add('One Tap pedido y botón de Google listo');
      } catch (e) {
        add(`error de Google: ${String(e)}`);
      }
    })();
    return () => {
      document.removeEventListener('securitypolicyviolation', onViolation);
    };
  }, []);

  return (
    <main className="p-4 font-sans">
      <h1>Spike T-08 · Google</h1>
      <div ref={googleRef} className="my-4" />
      <pre data-testid="log" className="text-xs whitespace-pre-wrap">
        {log.join('\n')}
      </pre>
    </main>
  );
}

export const Route = createFileRoute('/spike/google')({ component: SpikeGoogle });
