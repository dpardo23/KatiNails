// cspell:ignore angelo zyxw
import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { checkPassword, missingPasswordRules, passwordExcess } from './password.ts';

const ana = { names: ['Ana'], email: 'ana@correo.com', phone: '+59171234567' };
const nobody = { names: [], email: '' };

describe('HU-CUE-001 · Reglas de la contraseña en el dominio', () => {
  test.each([
    ['luna verde de enero', []],
    ['Luna2026!', []],
    ['Ab1!', ['incomplete']],
    ['luna2026', ['incomplete']],
    ['LUNA2026!', ['incomplete']],
    ['LunaVerde!', ['incomplete']],
    ['Luna20266', ['incomplete']],
    ['ssssssss', ['incomplete', 'repeated']],
    ['Ssssss1!', ['repeated']],
    ['Luna1234!', ['sequence']],
    ['Ana2026!!', ['personal']],
    ['Xx!71234567', ['sequence', 'personal']],
    ['mi katinails favorito', ['personal']],
    ['ana', ['incomplete', 'personal']],
  ])('HU-CUE-001 · con los datos de Ana, "%s" da %j', (password, problems) => {
    expect(checkPassword(password, ana)).toEqual(problems);
  });

  test.each([
    ['luna', ['length', 'uppercase', 'digit', 'symbol']],
    ['', ['length', 'lowercase', 'uppercase', 'digit', 'symbol']],
    ['Luna202', ['length', 'symbol']],
    ['Luna202!', []],
    ['ÑÁÉ2026!', ['lowercase']],
    ['ñáé2026!', ['uppercase']],
    ['Luna 2026', ['symbol']],
    ['Luna2026🌙', []],
    ['Luna2026a\u0301', ['symbol']],
    ['luna verde de l', ['uppercase', 'digit', 'symbol']],
    ['luna verde de lu', []],
  ])('HU-CUE-001 · a "%s" le falta %j', (password, missing) => {
    expect(missingPasswordRules(password)).toEqual(missing);
  });

  test.each([
    ['luna sss verde sol', []],
    ['luna ssss verde sol', ['repeated']],
    ['luna sSsS verde sol', ['repeated']],
    ['luna    verde de sol', ['repeated']],
    ['luna 🌙🌙🌙🌙 verde sol', ['repeated']],
    ['luna 123 verde sol', []],
    ['luna 1234 verde sol', ['sequence']],
    ['luna 9876 verde sol', ['sequence']],
    ['luna aBcD verde sol', ['sequence']],
    ['luna zyxw verde sol', ['sequence']],
    ['luna 91234 verde sol', ['sequence']],
    ['luna 1243 verde sol', []],
    ['luna 1232 verde sol', []],
    ['luna 1357 verde sol', []],
    ['luna 12ab34 verde sol', []],
    ['luna 789:; verde sol', []],
  ])('HU-CUE-001 · repeticiones y secuencias: "%s" da %j', (password, problems) => {
    expect(checkPassword(password, nobody)).toEqual(problems);
  });

  test.each([
    ['64 caracteres', 'x'.repeat(64), 0],
    ['65 caracteres', 'x'.repeat(65), 1],
    ['70 caracteres', 'x'.repeat(70), 6],
    ['72 bytes con ñ', 'ñ'.repeat(36), 0],
    ['74 bytes con ñ', 'ñ'.repeat(37), 1],
    ['72 bytes con €', '€'.repeat(24), 0],
    ['75 bytes con €', '€'.repeat(25), 1],
    ['72 bytes con emojis', '🌙'.repeat(18), 0],
    ['80 bytes con emojis', '🌙'.repeat(20), 2],
    ['72 bytes en el último carácter de 1 byte', '\u007f'.repeat(8) + 'ñ'.repeat(32), 0],
    ['72 bytes en el primer carácter de 2 bytes', '\u0080'.repeat(36), 0],
    ['74 bytes en el último carácter de 2 bytes', '\u07ff'.repeat(37), 1],
    ['72 bytes en el último carácter de 2 bytes', '\u07ff'.repeat(36), 0],
    ['75 bytes en el primer carácter de 3 bytes', '\u0800'.repeat(25), 1],
    ['72 bytes en el último carácter de 3 bytes', '\uffff'.repeat(24), 0],
    ['76 bytes en el primer carácter de 4 bytes', '\u{10000}'.repeat(19), 1],
  ])('HU-CUE-001 · largo de la contraseña: %s', (_case, password, extra) => {
    expect(passwordExcess(password)).toBe(extra);
    expect(checkPassword(password, nobody).includes('too_long')).toBe(extra > 0);
  });

  test.each([
    ['una palabra del nombre', 'luna maria 88', { names: ['Ana María'] }],
    ['un apellido', 'xx-PEREZ-xx', { names: ['Lucía', 'Pérez'] }],
    ['un nombre compuesto de partes cortas', 'xx li-an xx', { names: ['Li-An'] }],
    ['un nombre con guion', 'xx-MARIA-xx', { names: ['Ana-María'] }],
    ['un apellido con apóstrofo', 'xx angelo xx', { names: ["D'Angelo"] }],
    ['un nombre con la tilde separada', 'xx jose xx', { names: ['Jose\u0301'] }],
    ['el correo completo', 'xx io@correo.com', { email: ' Io@Correo.com ' }],
    ['la parte local del correo', 'sol.77-luna', { email: 'Sol.77@correo.com' }],
    ['el celular con prefijo', '+59171234567', { phone: '+59171234567' }],
    ['el número nacional', 'xx71234567', { phone: '+59171234567' }],
    ['el nombre del salón', 'KATINAILS'.replace('I', 'Í'), {}],
  ])('HU-CUE-001 · rechaza %s', (_case, password, person) => {
    expect(checkPassword(password, { ...nobody, ...person })).toContain('personal');
  });

  test.each([
    ['un nombre de 2 letras', 'luz de enero', { names: ['Lu De'] }],
    ['un nombre de 2 letras con tilde separada', 'luz de enero', { names: ['Lu\u0301'] }],
    ['"los" de un apellido', 'todos los gatos pardos', { names: ['De los Ríos'] }],
    ['"del" de un nombre', 'luna del campo verde', { names: ['María Del Carmen'] }],
    ['una parte local de 2 caracteres', 'luz de enero', { email: 'lu@correo.com' }],
    ['un correo a medio escribir', 'luz de enero', { email: 'l' }],
    ['nombres vacíos', 'luz de enero', { names: ['', '  '] }],
    ['un celular a medio escribir', 'clave+5917 azul', { phone: '+5917' }],
  ])('HU-CUE-001 · no marca %s', (_case, password, person) => {
    expect(checkPassword(password, { ...nobody, ...person })).not.toContain('personal');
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
});
