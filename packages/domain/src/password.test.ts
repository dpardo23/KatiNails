import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import {
  checkPassword,
  PASSWORD_MAX_BYTES,
  PASSWORD_MAX_LENGTH,
  PASSWORD_MIN_LENGTH,
  passwordStrength,
} from './password.ts';

const ana = { names: ['Ana'], email: 'ana@correo.com', phone: '+59171234567' };
const nobody = { names: [], email: '', phone: '' };

describe('HU-CUE-001 · contraseña', () => {
  test('HU-CUE-001 · los límites son 8 y 64 caracteres, y 72 bytes', () => {
    expect([PASSWORD_MIN_LENGTH, PASSWORD_MAX_LENGTH, PASSWORD_MAX_BYTES]).toEqual([8, 64, 72]);
  });

  test.each([
    ['luna verde de enero', []],
    ['Ab1!', ['too_short']],
    ['ana12345', ['personal']],
    ['71234567xx', ['personal']],
    ['mi katinails favorito', ['personal']],
    ['a'.repeat(65), ['too_long']],
    ['ana', ['too_short', 'personal']],
  ])('HU-CUE-001 · con los datos de Ana, "%s" da %j', (password, problems) => {
    expect(checkPassword(password, ana)).toEqual(problems);
  });

  test.each([
    ['7 caracteres', 'x'.repeat(7), ['too_short']],
    ['8 caracteres', 'x'.repeat(8), []],
    ['7 emojis', '🌙'.repeat(7), ['too_short']],
    ['8 emojis', '🌙'.repeat(8), []],
    ['64 caracteres', 'x'.repeat(64), []],
    ['72 bytes con ñ', 'ñ'.repeat(36), []],
    ['74 bytes con ñ', 'ñ'.repeat(37), ['too_long']],
    ['72 bytes con €', '€'.repeat(24), []],
    ['75 bytes con €', '€'.repeat(25), ['too_long']],
    ['72 bytes con emojis', '🌙'.repeat(18), []],
    ['76 bytes con emojis', '🌙'.repeat(19), ['too_long']],
    ['72 bytes en el último carácter de 1 byte', '\u007f'.repeat(8) + 'ñ'.repeat(32), []],
    ['72 bytes en el primer carácter de 2 bytes', '\u0080'.repeat(36), []],
    ['74 bytes en el último carácter de 2 bytes', '\u07ff'.repeat(37), ['too_long']],
    ['72 bytes en el último carácter de 2 bytes', '\u07ff'.repeat(36), []],
    ['75 bytes en el primer carácter de 3 bytes', '\u0800'.repeat(25), ['too_long']],
    ['72 bytes en el último carácter de 3 bytes', '\uffff'.repeat(24), []],
    ['76 bytes en el primer carácter de 4 bytes', '\u{10000}'.repeat(19), ['too_long']],
  ])('HU-CUE-001 · largo de la contraseña: %s', (_case, password, problems) => {
    expect(checkPassword(password, nobody)).toEqual(problems);
  });

  test.each([
    ['una palabra del nombre', 'luna maria 88', { names: ['Ana María'] }],
    ['un apellido', 'xx-PEREZ-xx', { names: ['Lucía', 'Pérez'] }],
    ['un nombre con la tilde separada', 'xx jose xx', { names: ['Jose\u0301'] }],
    ['el correo completo', 'xx io@correo.com', { email: ' Io@Correo.com ' }],
    ['la parte local del correo', 'sol.77-luna', { email: 'Sol.77@correo.com' }],
    ['el celular con prefijo', '+59171234567', { phone: '+59171234567' }],
    ['el número nacional', 'xx71234567', { phone: '+59171234567' }],
    ['el nombre del salón', 'KATINAILS'.replace('I', 'Í'), {}],
  ])('HU-CUE-001 · rechaza %s', (_case, password, person) => {
    expect(checkPassword(password, { ...nobody, ...person })).toEqual(['personal']);
  });

  test.each([
    ['un nombre de 2 letras', 'luz de enero', { names: ['Lu De'] }],
    ['un nombre de 2 letras con tilde separada', 'luz de enero', { names: ['Lu\u0301'] }],
    ['una parte local de 2 caracteres', 'luz de enero', { email: 'lu@correo.com' }],
    ['un correo a medio escribir', 'luz de enero', { email: 'l' }],
    ['nombres vacíos', 'luz de enero', { names: ['', '  '] }],
    ['un celular a medio escribir', 'clave+5917 azul', { phone: '+5917' }],
  ])('HU-CUE-001 · no marca %s', (_case, password, person) => {
    expect(checkPassword(password, { ...nobody, ...person })).toEqual([]);
  });

  test('HU-CUE-001 · el nombre se detecta con otra caja o sin tildes', () => {
    const name = fc.stringMatching(/^[a-z\u00e0-\u00f6]{3,12}$/);
    const filler = fc.stringMatching(/^[0-9 ]{4,10}$/);
    const disguise = fc.constantFrom(
      (value: string) => value.toUpperCase(),
      (value: string) => value.normalize('NFD'),
      (value: string) => value.normalize('NFD').replace(/\p{M}/gu, ''),
    );
    fc.assert(
      fc.property(name, filler, filler, disguise, (value, before, after, change) => {
        const password = `${before}${change(value)}${after}`;
        expect(checkPassword(password, { ...nobody, names: [value] })).toContain('personal');
      }),
    );
  });

  test.each([
    ['', 'weak'],
    ['Ab1!xyz', 'weak'],
    ['a'.repeat(30), 'weak'],
    ['abcd'.repeat(5), 'weak'],
    ['12345678', 'weak'],
    ['mariposa', 'weak'],
    ['abcdefghijk', 'weak'],
    ['MARIPOSA', 'weak'],
    ['mariposa7', 'fair'],
    ['Mariposa', 'fair'],
    ['mariposa!', 'fair'],
    ['abcdefghijkl', 'fair'],
    ['abcde'.repeat(3), 'fair'],
    ['abcdefg'.repeat(3), 'fair'],
    ['abcdefgh'.repeat(2), 'strong'],
    ['Mariposa77x', 'fair'],
    ['Mariposa777x', 'strong'],
    ['mariposa azul 7', 'strong'],
    ['abcdefghijklmno', 'fair'],
    ['abcdefghijklmnop', 'strong'],
    ['luna verde de enero', 'strong'],
  ])('HU-CUE-001 · la fortaleza de "%s" es %s', (password, expected) => {
    expect(passwordStrength(password)).toBe(expected);
  });
});
