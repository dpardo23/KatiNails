import { afterEach, describe, expect, it, vi } from 'vitest';
import { createEmailCodes } from './email-codes.ts';
import { createSecrets } from './secrets.ts';

const KIND = 'email_verification';
const ACCOUNT = 'cuenta-1';
const EMAIL = 'ana@correo.com';
const codes = createEmailCodes('una llave');

afterEach(() => {
  vi.restoreAllMocks();
});

/** La fuente criptográfica entrega estos números, en orden. */
function randomValues(...values: number[]) {
  return vi.spyOn(crypto, 'getRandomValues').mockImplementation((array) => {
    (array as unknown as Uint32Array)[0] = values.shift() ?? 0;
    return array;
  });
}

describe('HU-CUE-002 · Código aleatorio de 6 dígitos', () => {
  it('HU-CUE-002 · sale de la fuente criptográfica y conserva los ceros a la izquierda', () => {
    const source = randomValues(42, 0, 1_999_999);
    expect([codes.generate(), codes.generate(), codes.generate()]).toEqual([
      '000042',
      '000000',
      '999999',
    ]);
    expect(source).toHaveBeenCalledTimes(3);
  });

  it('HU-CUE-002 · descarta los números que harían más probables a unos códigos', () => {
    randomValues(4_294_967_295, 4_294_000_000, 4_293_999_999);
    expect(codes.generate()).toBe('999999');
  });

  it('HU-CUE-002 · siempre tiene 6 dígitos', () => {
    for (let count = 0; count < 1000; count += 1) expect(codes.generate()).toMatch(/^\d{6}$/);
  });
});

describe('HU-CUE-002 · Comparación en tiempo constante', () => {
  it('HU-CUE-002 · la hace crypto.subtle.verify, coincidan los dígitos que coincidan', async () => {
    const verify = vi.spyOn(crypto.subtle, 'verify');
    const hash = await codes.hash(KIND, 'id-1', ACCOUNT, '482913');
    expect(hash).toHaveLength(32);
    expect(await codes.matches(KIND, 'id-1', ACCOUNT, '482913', hash)).toBe(true);
    const wrong = ['000000', '400000', '482000', '482910'];
    for (const code of wrong)
      expect(await codes.matches(KIND, 'id-1', ACCOUNT, code, hash)).toBe(false);
    expect(verify).toHaveBeenCalledTimes(wrong.length + 1);
  });

  it('HU-CUE-002 · la huella depende de la fila y de la llave', async () => {
    const hash = await codes.hash(KIND, 'id-1', ACCOUNT, '482913');
    expect(await codes.matches(KIND, 'id-2', ACCOUNT, '482913', hash)).toBe(false);
    const other = createEmailCodes('otra llave');
    expect(await other.matches(KIND, 'id-1', ACCOUNT, '482913', hash)).toBe(false);
  });
});

describe('HU-CUE-002 · código cifrado para el envío', () => {
  it('HU-CUE-002 · se abre solo con su fila, su correo y su llave, y no lleva el código en claro', async () => {
    const sealed = await codes.seal(KIND, 'id-1', EMAIL, '482913');
    expect(sealed).not.toBe(await codes.seal(KIND, 'id-1', EMAIL, '482913'));
    expect(atob(sealed)).not.toContain('482913');
    expect(await codes.open(KIND, 'id-1', EMAIL, sealed)).toBe('482913');
    await expect(codes.open(KIND, 'id-2', EMAIL, sealed)).rejects.toThrow();
    await expect(codes.open(KIND, 'id-1', 'otra@correo.com', sealed)).rejects.toThrow();
    await expect(
      createEmailCodes('otra llave').open(KIND, 'id-1', EMAIL, sealed),
    ).rejects.toThrow();
    // La API cifra lo demás con otra llave.
    const context = JSON.stringify([KIND, 'id-1', EMAIL]);
    await expect(createSecrets('una llave').open(sealed, context)).rejects.toThrow();
  });
});

describe('HU-CUE-006 · cada código sirve para una cuenta y un uso', () => {
  it('HU-CUE-006 · la huella depende de la cuenta y del tipo', async () => {
    for (const kind of [KIND, 'password_reset'] as const) {
      const hash = await codes.hash(kind, 'id-1', ACCOUNT, '482913');
      expect(await codes.matches(kind, 'id-1', ACCOUNT, '482913', hash)).toBe(true);
      expect(await codes.matches(kind, 'id-1', 'cuenta-2', '482913', hash)).toBe(false);
      const other = kind === KIND ? 'password_reset' : KIND;
      expect(await codes.matches(other, 'id-1', ACCOUNT, '482913', hash)).toBe(false);
    }
  });

  it('HU-CUE-006 · un código cifrado no se abre como el de otro tipo', async () => {
    const sealed = await codes.seal('password_reset', 'id-1', EMAIL, '482913');
    expect(await codes.open('password_reset', 'id-1', EMAIL, sealed)).toBe('482913');
    await expect(codes.open(KIND, 'id-1', EMAIL, sealed)).rejects.toThrow();
  });
});
