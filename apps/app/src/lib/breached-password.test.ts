import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { BreachedPasswords } from './breached-password.ts';

// Valor conocido de la documentación del servicio.
const PASSWORD = 'password';
const HASH = '5BAA61E4C9B93F3F0682250B6CF8331B7EE68FD8';
const SUFFIX = HASH.slice(5);

describe('HU-CUE-001 · Contraseña filtrada', () => {
  const request = vi.fn<typeof fetch>();
  let breaches: BreachedPasswords;

  beforeEach(() => {
    request.mockReset();
    vi.stubGlobal('fetch', request);
    breaches = new BreachedPasswords();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('solo envía los 5 primeros caracteres de la huella y pide relleno', async () => {
    request.mockResolvedValue(new Response(''));
    await breaches.check(PASSWORD);
    const [url, options] = request.mock.calls[0] ?? [];
    expect(url).toBe(`https://api.pwnedpasswords.com/range/${HASH.slice(0, 5)}`);
    expect(options).toMatchObject({ headers: { 'Add-Padding': 'true' } });
  });

  it('la reconoce en la lista', async () => {
    request.mockResolvedValue(new Response(`0000:3\r\n${SUFFIX}:12\r\n`));
    await expect(breaches.check(PASSWORD)).resolves.toBe('breached');
    expect(breaches.isBreached(PASSWORD)).toBe(true);
    breaches.forget();
    expect(breaches.isBreached(PASSWORD)).toBe(false);
  });

  it('una línea de relleno, con cero apariciones, no cuenta', async () => {
    request.mockResolvedValue(new Response(`${SUFFIX}:0`));
    await expect(breaches.check(PASSWORD)).resolves.toBe('safe');
  });

  it('pregunta una sola vez por la misma contraseña', async () => {
    request.mockResolvedValue(new Response(''));
    await Promise.all([breaches.check(PASSWORD), breaches.check(PASSWORD)]);
    await breaches.check(PASSWORD);
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('si el servicio falla no bloquea, y la próxima vez pregunta de nuevo', async () => {
    request.mockRejectedValueOnce(new TypeError('sin red'));
    request.mockResolvedValueOnce(new Response('', { status: 503 }));
    await expect(breaches.check(PASSWORD)).resolves.toBe('unknown');
    await expect(breaches.check(PASSWORD)).resolves.toBe('unknown');
    expect(breaches.isBreached(PASSWORD)).toBe(false);
    expect(request).toHaveBeenCalledTimes(2);
  });

  it('ignora la respuesta de una contraseña que ya cambió', async () => {
    let answer: (response: Response) => void = () => undefined;
    request.mockReturnValueOnce(new Promise((resolve) => (answer = resolve)));
    request.mockResolvedValueOnce(new Response(''));
    const old = breaches.check(PASSWORD);
    await vi.waitFor(() => {
      expect(request).toHaveBeenCalledTimes(1);
    });
    await breaches.check('otra frase distinta');
    answer(new Response(`${SUFFIX}:9`));
    await old;
    expect(breaches.isBreached(PASSWORD)).toBe(false);
  });
});
