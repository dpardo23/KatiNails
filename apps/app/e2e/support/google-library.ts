import type { BrowserContext } from '@playwright/test';

const GOOGLE = 'https://accounts.google.com/gsi/**';

interface FakeGoogle {
  initialized: Record<string, unknown>[];
  drawn: Record<string, unknown>[];
}
declare global {
  interface Window {
    fakeGoogle: FakeGoogle;
  }
}

/**
 * Biblioteca de mentira con la forma de la real, medida el 29 dic 2026: primero un botón provisorio, que
 * con la CSP sale enorme, y después el definitivo en un marco de `width + 20` × 44 con márgenes de -2 y
 * -10, para que quepa el foco. El token llega de la ventana emergente.
 */
const LIBRARY = `
  (() => {
    const fake = (window.fakeGoogle = { initialized: [], drawn: [] });
    const frames = new Map();
    addEventListener('message', ({ data, origin }) => {
      if (origin !== 'https://accounts.google.com') return;
      const options = fake.initialized.at(-1);
      if (data.type === 'clicked') {
        window.open('https://accounts.google.com/gsi/select?nonce=' + options.nonce, 'google', 'popup,width=400,height=500');
      }
      if (data.type === 'credential') options.callback({ credential: data.credential, select_by: 'btn' });
      const drawn = data.type === 'resize' && frames.get(data.id);
      if (!drawn) return;
      const { frame, placeholder, width } = drawn;
      Object.assign(frame.style, { width: width + 20 + 'px', height: '44px', margin: '-2px -10px' });
      requestAnimationFrame(() => requestAnimationFrame(() => placeholder.remove()));
    });
    window.google = { accounts: { id: {
      initialize(options) { fake.initialized.push(options); },
      renderButton(parent, options) {
        fake.drawn.push(options);
        const wrapper = document.createElement('div');
        const placeholder = document.createElement('div');
        placeholder.setAttribute('role', 'button');
        placeholder.tabIndex = 0;
        placeholder.textContent = 'Continuar con Google';
        placeholder.style.height = '1007px';
        const frame = document.createElement('iframe');
        const id = 'gsi_' + fake.drawn.length;
        frame.title = 'Google';
        Object.assign(frame.style, { display: 'block', position: 'relative', border: '0', width: '0', height: '0' });
        frame.src = 'https://accounts.google.com/gsi/button?' + new URLSearchParams({ id, width: options.width, hl: options.locale });
        frames.set(id, { frame, placeholder, width: options.width });
        wrapper.append(placeholder, frame);
        parent.replaceChildren(wrapper);
      },
    } } };
  })();
`;

const TEXTS: Record<string, string> = {
  es: 'Continuar con Google',
  en: 'Continue with Google',
  pt: 'Continuar com o Google',
};

const LOGO = `<svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true">
  <path fill="#EA4335" d="M24 9.5c3.54 0 6.71 1.22 9.21 3.6l6.85-6.85C35.9 2.38 30.47 0 24 0 14.62 0 6.51 5.38 2.56 13.22l7.98 6.19C12.43 13.72 17.74 9.5 24 9.5z"/>
  <path fill="#4285F4" d="M46.98 24.55c0-1.57-.15-3.09-.38-4.55H24v9.02h12.94c-.58 2.96-2.26 5.48-4.78 7.18l7.73 6c4.51-4.18 7.09-10.36 7.09-17.65z"/>
  <path fill="#FBBC05" d="M10.53 28.59c-.48-1.45-.76-2.99-.76-4.59s.27-3.14.76-4.59l-7.98-6.19C.92 16.46 0 20.12 0 24c0 3.88.92 7.54 2.56 10.78l7.97-6.19z"/>
  <path fill="#34A853" d="M24 48c6.48 0 11.93-2.13 15.89-5.81l-7.73-6c-2.15 1.45-4.92 2.3-8.16 2.3-6.26 0-11.57-4.22-13.47-9.91l-7.98 6.19C6.51 42.62 14.62 48 24 48z"/>
</svg>`;

function buttonPage({ searchParams }: URL): string {
  const id = searchParams.get('id') ?? '';
  const text = TEXTS[searchParams.get('hl') ?? ''] ?? '';
  return `<!doctype html><html lang="es"><title>Google</title>
    <style>
      body { margin: 0; padding: 2px 10px; overflow: hidden; }
      button { box-sizing: border-box; display: flex; align-items: center; justify-content: center; gap: 12px;
        width: 100%; height: 40px; border: 1px solid #dadce0; border-radius: 20px; background: #fff; color: #3c4043;
        cursor: pointer; font: 500 14px arial, sans-serif; letter-spacing: 0.25px; white-space: nowrap; }
      button:focus-visible { border-color: transparent; outline: 2px solid #00639b; }
    </style>
    <button>${LOGO}<span>${text}</span></button>
    <script>
      const tell = (type) => parent.postMessage({ type, id: '${id}' }, '*');
      document.querySelector('button').onclick = () => tell('clicked');
      tell('resize');
    </script></html>`;
}

const popupPage = ({ searchParams }: URL) => `<!doctype html><title>Google</title>
  <button>Ana Pérez</button>
  <script>
    document.querySelector('button').onclick = () => {
      opener.postMessage({ type: 'credential', credential: 'token-${searchParams.get('nonce') ?? ''}' }, '*');
      // Un instante después: el toque termina antes de que se cierre.
      setTimeout(close, 50);
    };
  </script>`;

/** Google de mentira. En el contexto y no en la página: la ventana emergente es otra página. */
export async function mockGoogle(context: BrowserContext) {
  await context.route(GOOGLE, (route) => {
    const url = new URL(route.request().url());
    if (url.pathname === '/gsi/client') {
      return route.fulfill({ contentType: 'text/javascript', body: LIBRARY });
    }
    const body = url.pathname === '/gsi/button' ? buttonPage(url) : popupPage(url);
    return route.fulfill({ contentType: 'text/html; charset=utf-8', body });
  });
}
