import { describe, expect, it } from 'vitest';
import { createSecrets } from './secrets.ts';

const secrets = createSecrets('una llave');

describe('HU-CUE-001 · huellas y cifrado', () => {
  it('HU-CUE-001 · la huella depende de la llave, del comando y del cuerpo', async () => {
    const hash = await secrets.fingerprint('registro', 'cuerpo');
    expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(await createSecrets('una llave').fingerprint('registro', 'cuerpo')).toBe(hash);
    const others = await Promise.all([
      secrets.fingerprint('registro', 'otro'),
      secrets.fingerprint('otro', 'cuerpo'),
      createSecrets('otra llave').fingerprint('registro', 'cuerpo'),
    ]);
    expect(new Set([hash, ...others]).size).toBe(4);
  });

  it('HU-CUE-001 · cada contador tiene su propia huella', async () => {
    const buckets = await Promise.all([
      secrets.bucket('registro', 'ip', 'x'),
      secrets.bucket('registro', 'email', 'x'),
      secrets.bucket('otro', 'ip', 'x'),
      secrets.bucket('registro', 'email_ip_day', 'x'),
      secrets.bucket('registro', 'email_day', 'x'),
      secrets.bucket('registro', 'ip_day', 'x'),
    ]);
    expect(new Set(buckets).size).toBe(6);
    for (const bucket of buckets) expect(bucket).toMatch(/^[0-9a-f]{64}$/);
  });

  it('HU-CUE-001 · la marca de una llave no es su huella ni su contador', async () => {
    const mark = await secrets.keyMark('registro', 'llave');
    expect(mark).toMatch(/^[0-9a-f]{64}$/);
    expect(await createSecrets('una llave').keyMark('registro', 'llave')).toBe(mark);
    const others = await Promise.all([
      secrets.keyMark('registro', 'otra'),
      secrets.keyMark('otro', 'llave'),
      secrets.fingerprint('registro', 'llave'),
      createSecrets('otra llave').keyMark('registro', 'llave'),
    ]);
    expect(new Set([mark, ...others]).size).toBe(5);
  });

  it('HU-CUE-001 · lo cifrado se abre igual y nunca se repite', async () => {
    const [first, second] = await Promise.all([
      secrets.seal('sesión ñ', 'a'),
      secrets.seal('sesión ñ', 'a'),
    ]);
    expect(first).not.toBe(second);
    expect(await secrets.open(first, 'a')).toBe('sesión ñ');
  });

  it('HU-CUE-001 · no se abre con otra llave, en otro registro ni alterado', async () => {
    const sealed = await secrets.seal('sesión', 'a');
    const altered = `${sealed.startsWith('A') ? 'B' : 'A'}${sealed.slice(1)}`;
    await expect(createSecrets('otra').open(sealed, 'a')).rejects.toThrow();
    await expect(secrets.open(sealed, 'b')).rejects.toThrow();
    await expect(secrets.open(altered, 'a')).rejects.toThrow();
  });

  it('HU-CUE-002 · las llaves y los formatos ya guardados no cambian', async () => {
    const saved = await Promise.all([
      secrets.fingerprint('registro', 'cuerpo'),
      secrets.keyMark('registro', 'llave'),
      secrets.bucket('registro', 'ip', 'x'),
      secrets.open('Y/fJjevswDP/Y8agwh1gKeAp8qpJkxe9tBrLSXx3OqFbJBI=', 'a'),
    ]);
    expect(saved).toEqual([
      '4af481bb7a70b5372cf0b161bcbdf9388add68c1ef882a5132286ca4902c3328',
      '1f76a1998777fab993daeb0f00ab82fae645d1754cd90b5f81620607efd2cf47',
      'e76c65d31dab9a5bbe69e1467b761437bc57ff34091bc8a840c739a26ae575c5',
      'sesión',
    ]);
  });
});
