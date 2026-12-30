import { hashHex } from './hash.ts';

const SCRIPT_URL = 'https://accounts.google.com/gsi/client';

export interface GoogleCredential {
  idToken: string;
  /** En claro: el token lleva su huella. */
  nonce: string;
}

interface GoogleIdentity {
  initialize: (options: {
    client_id: string;
    nonce: string;
    callback: (response: { credential: string }) => void;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      type: 'standard';
      theme: 'outline';
      size: 'large';
      shape: 'pill';
      text: 'continue_with';
      logo_alignment: 'center';
      width: number;
      locale: string;
    },
  ) => void;
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleIdentity } };
  }
}

type Listener = (credential: GoogleCredential) => void;

let loading: Promise<GoogleIdentity> | undefined;
let listener: Listener | undefined;

/** Atiende a quien elige una cuenta. Hay uno solo: el de la pantalla que se ve. */
export function onGoogleCredential(next: Listener): () => void {
  listener = next;
  return () => {
    if (listener === next) listener = undefined;
  };
}

function loadScript(): Promise<GoogleIdentity> {
  return new Promise((resolve, reject) => {
    const script = document.createElement('script');
    const fail = () => {
      script.remove();
      reject(new Error('Google no cargó'));
    };
    script.src = SCRIPT_URL;
    script.async = true;
    script.onerror = fail;
    script.onload = () => {
      if (window.google) resolve(window.google.accounts.id);
      else fail();
    };
    document.head.append(script);
  });
}

/** Termina la tarea en curso: si la persona toca o escribe, la página responde antes de seguir. */
const pause = () => new Promise((resolve) => setTimeout(resolve));

async function start(): Promise<GoogleIdentity> {
  const nonce = crypto.randomUUID();
  const [google, nonceHash] = await Promise.all([loadScript(), hashHex('SHA-256', nonce)]);
  await pause();
  // Sin pedir permisos: la biblioteca usa solo `openid`, `email` y `profile`.
  google.initialize({
    client_id: import.meta.env.VITE_GOOGLE_CLIENT_ID,
    nonce: nonceHash,
    callback: ({ credential }) => listener?.({ idToken: credential, nonce }),
  });
  await pause();
  return google;
}

/** Carga y configura la biblioteca una sola vez. Si falla, la próxima llamada lo intenta de nuevo. */
export function loadGoogle(): Promise<GoogleIdentity> {
  loading ??= start().catch((error: unknown) => {
    loading = undefined;
    throw error;
  });
  return loading;
}
