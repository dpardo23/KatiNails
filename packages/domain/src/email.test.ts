import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import { canonicalEmail, EMAIL_MAX_LENGTH, normalizeEmailForDuplicates } from './email.ts';

const word = fc.stringMatching(/^[a-z0-9]{1,10}$/);
const domain = fc.constantFrom('gmail.com', 'GMAIL.com', 'hotmail.com', 'correo.com.bo');
const email = fc
  .tuple(fc.stringMatching(/^[A-Za-z0-9][A-Za-z0-9.+_-]{0,20}$/), domain)
  .map(([local, host]) => `${local}@${host}`);

describe('HU-CUE-001 · correo', () => {
  test('HU-CUE-001 · el correo se guarda sin espacios alrededor y en minúsculas', () => {
    expect(canonicalEmail('  Ana.Perez@Gmail.com ')).toBe('ana.perez@gmail.com');
  });

  test('HU-CUE-001 · el correo admite hasta 254 caracteres', () => {
    expect(EMAIL_MAX_LENGTH).toBe(254);
  });

  test.each([
    ['Ana.Perez+x@GMAIL.com', 'anaperez@gmail.com'],
    [' a.n.a+uno+dos@gmail.com ', 'ana@gmail.com'],
    ['Ana.Perez@Hotmail.com', 'ana.perez@hotmail.com'],
    ['ana+salon@hotmail.com', 'ana+salon@hotmail.com'],
    ['ana.perez@mail.gmail.com', 'ana.perez@mail.gmail.com'],
    ['Sin.Arroba+x', 'sin.arroba+x'],
  ])('HU-CUE-001 · %s se normaliza a %s para buscar duplicados', (input, expected) => {
    expect(normalizeEmailForDuplicates(input)).toBe(expected);
  });

  test('HU-CUE-001 · normalizar dos veces da el mismo resultado', () => {
    fc.assert(
      fc.property(email, (value) => {
        const once = normalizeEmailForDuplicates(value);
        expect(normalizeEmailForDuplicates(once)).toBe(once);
      }),
    );
  });

  test('HU-CUE-001 · los puntos y el "+" no distinguen un Gmail de otro', () => {
    fc.assert(
      fc.property(fc.array(word, { minLength: 1, maxLength: 4 }), word, (parts, tag) => {
        expect(normalizeEmailForDuplicates(`${parts.join('.')}+${tag}@gmail.com`)).toBe(
          `${parts.join('')}@gmail.com`,
        );
      }),
    );
  });
});
