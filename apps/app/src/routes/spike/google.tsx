// Spike T-04, prueba 26: inicio de sesión con Google y Turnstile bajo la CSP de la web. Se borra al cerrar la prueba.
import { createFileRoute } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';

const SUPABASE = import.meta.env['VITE_SUPABASE_URL'] as string;
const KEY = import.meta.env['VITE_SUPABASE_PUBLISHABLE_KEY'] as string;
const GOOGLE_CLIENT_ID = import.meta.env['VITE_GOOGLE_CLIENT_ID'] as string;
const TURNSTILE_SITE_KEY = import.meta.env['VITE_TURNSTILE_SITE_KEY'] as string;

interface GoogleId {
  initialize: (options: {
    client_id: string;
    nonce: string;
    callback: (response: { credential: string }) => void;
  }) => void;
  renderButton: (element: HTMLElement, options: Record<string, string>) => void;
}
interface Turnstile {
  render: (
    element: HTMLElement,
    options: { sitekey: string; callback: (token: string) => void },
  ) => void;
}
declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } };
    turnstile?: Turnstile;
  }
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

function SpikeGoogle() {
  const [log, setLog] = useState<string[]>([]);
  const googleRef = useRef<HTMLDivElement>(null);
  const turnstileRef = useRef<HTMLDivElement>(null);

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
          callback: (response) => {
            void (async () => {
              const res = await fetch(`${SUPABASE}/auth/v1/token?grant_type=id_token`, {
                method: 'POST',
                headers: { apikey: KEY, 'content-type': 'application/json' },
                body: JSON.stringify({ provider: 'google', id_token: response.credential, nonce }),
              });
              const session = (await res.json()) as { user?: { email?: string } };
              add(`sesión con Google: ${String(res.status)} ${String(session.user?.email)}`);
            })();
          },
        });
        id.renderButton(googleRef.current, { theme: 'outline', size: 'large' });
        add('botón de Google listo');
      } catch (e) {
        add(`error de Google: ${String(e)}`);
      }
      try {
        await loadScript('https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit');
        if (!window.turnstile || !turnstileRef.current) throw new Error('Turnstile no quedó listo');
        window.turnstile.render(turnstileRef.current, {
          sitekey: TURNSTILE_SITE_KEY,
          callback: (token) => {
            (window as unknown as { __turnstileToken: string }).__turnstileToken = token;
            add(`Turnstile: ficha recibida (${String(token.length)} caracteres)`);
          },
        });
      } catch (e) {
        add(`error de Turnstile: ${String(e)}`);
      }
    })();
    return () => {
      document.removeEventListener('securitypolicyviolation', onViolation);
    };
  }, []);

  return (
    <main className="p-4 font-sans">
      <h1>Prueba 26</h1>
      <div ref={turnstileRef} className="my-4" />
      <div ref={googleRef} className="my-4" />
      <pre data-testid="log" className="text-xs whitespace-pre-wrap">
        {log.join('\n')}
      </pre>
    </main>
  );
}

export const Route = createFileRoute('/spike/google')({ component: SpikeGoogle });
