// cspell:ignore Muñoz
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  finishOnboarding,
  namesFromGoogle,
  pendingOnboarding,
  startOnboarding,
  syncOnboarding,
} from './onboarding.ts';
import { SESSION_KEY } from './session-key.ts';
import { openBrowser, sessionOf } from './testing-browser.ts';

const KEY = 'katinails.onboarding';
const ANA = { firstNames: 'Ana', lastNames: 'Pérez', isRestarted: true };

/** Token como el de Google: el texto va en UTF-8 y el alfabeto es el de las direcciones. */
function tokenWith(claims: object): string {
  const bytes = new TextEncoder().encode(JSON.stringify(claims));
  const payload = btoa(String.fromCharCode(...bytes))
    .replaceAll('+', '-')
    .replaceAll('/', '_');
  return `cabecera.${payload}.firma`;
}

let browser: ReturnType<typeof openBrowser>;
beforeEach(() => {
  browser = openBrowser();
  return () => {
    vi.unstubAllGlobals();
  };
});

describe('HU-CUE-020 · Nombres que entrega Google', () => {
  it('HU-CUE-020 · con tildes y eñes', () => {
    const token = tokenWith({ given_name: 'José', family_name: 'Muñoz', name: 'José Muñoz' });
    expect(namesFromGoogle(token)).toEqual({ firstNames: 'José', lastNames: 'Muñoz' });
  });

  it('HU-CUE-020 · sin apellido, queda vacío', () => {
    expect(namesFromGoogle(tokenWith({ given_name: 'Ana' }))).toEqual({
      firstNames: 'Ana',
      lastNames: '',
    });
  });

  it.each(['token', 'a.%%%.c', tokenWith({ given_name: 7, family_name: null })])(
    'HU-CUE-020 · con un token que no se entiende, los dos vacíos: %s',
    (token) => {
      expect(namesFromGoogle(token)).toEqual({ firstNames: '', lastNames: '' });
    },
  );
});

describe('HU-CUE-020 · Falta el primer paso', () => {
  it.each([
    ['en la pestaña, si la sesión es de la pestaña', 'tab', 'phone'],
    ['en el teléfono, si la sesión dura', 'phone', 'tab'],
  ] as const)('HU-CUE-020 · se guarda %s', (_case, place, other) => {
    browser[place].setItem(SESSION_KEY, sessionOf('ana'));
    startOnboarding(ANA);
    expect(pendingOnboarding()).toEqual({ ...ANA, accountId: 'ana' });
    expect(browser[place].getItem(KEY)).not.toBeNull();
    expect(browser[other].getItem(KEY)).toBeNull();
  });

  it('HU-CUE-020 · vale solo para la cuenta que está abierta', () => {
    browser.phone.setItem(SESSION_KEY, sessionOf('ana'));
    startOnboarding(ANA);
    browser.phone.setItem(SESSION_KEY, sessionOf('bea'));
    expect(pendingOnboarding()).toBeUndefined();
    browser.phone.removeItem(SESSION_KEY);
    expect(pendingOnboarding()).toBeUndefined();
  });

  it('HU-CUE-020 · al terminar no queda nada, y lo de otra cuenta sigue', () => {
    browser.phone.setItem(SESSION_KEY, sessionOf('ana'));
    startOnboarding(ANA);
    browser.tab.setItem(SESSION_KEY, sessionOf('bea'));
    startOnboarding({ ...ANA, firstNames: 'Bea' });
    finishOnboarding();
    expect(pendingOnboarding()).toBeUndefined();
    expect(browser.tab.getItem(KEY)).toBeNull();
    expect(browser.phone.getItem(KEY)).not.toBeNull();
    finishOnboarding('ana');
    expect(browser.phone.getItem(KEY)).toBeNull();
  });

  it('HU-CUE-020 · con algo ilegible o el almacenamiento bloqueado, no falta nada', () => {
    browser.phone.setItem(SESSION_KEY, sessionOf('ana'));
    browser.phone.setItem(KEY, '{');
    expect(pendingOnboarding()).toBeUndefined();
    vi.stubGlobal('sessionStorage', undefined);
    expect(pendingOnboarding()).toBeUndefined();
    expect(() => {
      startOnboarding(ANA);
      finishOnboarding();
    }).not.toThrow();
  });
});

describe('HU-CUE-020 · Lo que dice la base manda', () => {
  beforeEach(() => {
    browser.phone.setItem(SESSION_KEY, sessionOf('ana'));
  });

  it('HU-CUE-020 · sin perfil y sin marca: falta el paso, con los datos vacíos', () => {
    expect(syncOnboarding(true)).toBe(true);
    expect(pendingOnboarding()).toEqual({
      accountId: 'ana',
      firstNames: '',
      lastNames: '',
      isRestarted: false,
    });
  });

  it('HU-CUE-020 · sin perfil y con marca: se queda como estaba', () => {
    startOnboarding(ANA);
    expect(syncOnboarding(true)).toBe(false);
    expect(pendingOnboarding()).toMatchObject(ANA);
  });

  it('HU-CUE-020 · con perfil: lo terminó en otro lado', () => {
    expect(syncOnboarding(false)).toBe(false);
    startOnboarding(ANA);
    expect(syncOnboarding(false)).toBe(true);
    expect(pendingOnboarding()).toBeUndefined();
  });
});
