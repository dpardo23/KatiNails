import { vi } from 'vitest';

/** Token de una clienta. No está firmado: la app solo lee lo que dice. */
export const tokenFor = (sub: string) =>
  `cabecera.${btoa(JSON.stringify({ sub, user_role: 'client', session_id: `s-${sub}` }))}.firma`;

export const sessionOf = (sub: string) => JSON.stringify({ access_token: tokenFor(sub) });

function fakeStorage() {
  const items = new Map<string, string>();
  return {
    getItem: (key: string) => items.get(key) ?? null,
    setItem: (key: string, value: string) => void items.set(key, value),
    removeItem: (key: string) => void items.delete(key),
  };
}

/** Un navegador recién abierto: lo guardado en el teléfono y en la pestaña. */
export function openBrowser() {
  const phone = fakeStorage();
  const tab = fakeStorage();
  vi.stubGlobal('localStorage', phone);
  vi.stubGlobal('sessionStorage', tab);
  return { phone, tab };
}
