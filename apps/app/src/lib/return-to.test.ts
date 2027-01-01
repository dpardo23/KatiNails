// cspell:ignore Cogin egister
import { describe, expect, it } from 'vitest';
import { parseReturnTo, withReturnTo } from './return-to.ts';

it('HU-CUE-002 · La pantalla del código no es una página de origen', () => {
  expect(parseReturnTo('/verify-email?returnTo=/shop')).toBeUndefined();
  expect(parseReturnTo('/Verify-Email/')).toBeUndefined();
});

it('HU-CUE-008 · La pantalla de los documentos nuevos no es una página de origen', () => {
  expect(parseReturnTo('/legal-update?returnTo=/shop')).toBeUndefined();
  expect(parseReturnTo('/Legal-Update/')).toBeUndefined();
});

it('HU-CUE-020 · El primer paso no es una página de origen', () => {
  expect(parseReturnTo('/complete-profile?returnTo=/shop')).toBeUndefined();
  expect(parseReturnTo('/Complete-Profile/')).toBeUndefined();
});

it('HU-GEN-002 · Recuperar la contraseña no es una página de origen', () => {
  expect(parseReturnTo('/recover')).toBeUndefined();
  expect(parseReturnTo('/Recover/?x=1')).toBeUndefined();
});

it.each(['/%6Cogin', '/%72egister?returnTo=/shop', '/%', '/shop/%E0%A4%A'])(
  'HU-GEN-002 · rechaza una pantalla de acceso escrita con códigos, o un código roto: %s',
  (path) => {
    expect(parseReturnTo(path)).toBeUndefined();
  },
);

it('HU-GEN-002 · Una ruta con códigos válidos vuelve tal cual', () => {
  expect(parseReturnTo('/shop/u%C3%B1as')).toBe('/shop/u%C3%B1as');
});

describe('HU-CUE-001 · Página de origen', () => {
  it.each(['/', '/shop', '/book?step=5&service=gel', '/shop/red?color=%23f00#photos'])(
    'acepta la ruta interna %s con su búsqueda',
    (path) => {
      expect(parseReturnTo(path)).toBe(path);
    },
  );

  it.each([
    '//otro-sitio.com',
    '///otro-sitio.com',
    '/\\otro-sitio.com',
    '\\\\otro-sitio.com',
    '/\t/otro-sitio.com',
    '/\n/otro-sitio.com',
    '/..//otro-sitio.com',
    '/.//otro-sitio.com',
    'https://otro-sitio.com',
    'https:/otro-sitio.com',
    'javascript:alert(1)',
    'data:text/html,hola',
    ' /shop',
    'shop',
    '',
  ])('rechaza %j', (value) => {
    expect(parseReturnTo(value)).toBeUndefined();
  });

  it.each([undefined, null, 5, ['/shop'], { path: '/shop' }])(
    'rechaza %j, que no es texto',
    (v) => {
      expect(parseReturnTo(v)).toBeUndefined();
    },
  );

  it('no vuelve a las pantallas de acceso', () => {
    expect(parseReturnTo('/register?returnTo=/shop')).toBeUndefined();
    expect(parseReturnTo('/login/')).toBeUndefined();
  });

  it.each(['/LOGIN', '/Register', '/Login/?x=1'])(
    'no vuelve a las pantallas de acceso escritas con mayúsculas: %s',
    (path) => {
      expect(parseReturnTo(path)).toBeUndefined();
    },
  );
});

it('HU-CUE-006 · La página de origen viaja en la dirección, y sin ella queda limpia', () => {
  const origin = '/?design=flores&step=5';
  expect(withReturnTo('/login', origin)).toBe(`/login?returnTo=${encodeURIComponent(origin)}`);
  expect(withReturnTo('/login', undefined)).toBe('/login');
});
