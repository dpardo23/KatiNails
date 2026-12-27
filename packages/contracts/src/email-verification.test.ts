import { describe, expect, it } from 'vitest';
import { apiErrorSchema, parseEmailVerification, parseVerificationCodeRequest } from './index.ts';

const invalid = (...fields: string[]) => ({ ok: false, code: 'validation_failed', fields });

describe('HU-CUE-002 · contrato', () => {
  it('HU-CUE-002 · el código son 6 dígitos, también con ceros al inicio', () => {
    expect(parseEmailVerification({ code: '004821' })).toEqual({
      ok: true,
      data: { code: '004821' },
    });
  });

  it.each([
    undefined,
    482913,
    '',
    '48291',
    '4829134',
    '48291a',
    ' 482913',
    '482913\n',
    '４８２９１３',
  ])('HU-CUE-002 · rechaza el código %j', (code) => {
    expect(parseEmailVerification({ code })).toEqual(invalid('code'));
  });

  it('HU-CUE-002 · un campo de más se rechaza en los dos comandos', () => {
    const email = 'otra@correo.com';
    expect(parseEmailVerification({ code: '482913', email })).toEqual(invalid('email'));
    expect(parseVerificationCodeRequest({ email })).toEqual(invalid('email'));
  });

  it('HU-CUE-002 · pedir un código lleva un objeto vacío', () => {
    expect(parseVerificationCodeRequest({})).toEqual({ ok: true, data: {} });
    for (const body of [null, [], 'texto']) {
      expect(parseVerificationCodeRequest(body)).toEqual(invalid());
    }
  });

  it('HU-CUE-002 · el error dice cuántos intentos quedan', () => {
    const error = {
      error: 'code_invalid',
      request_id: 'a1b2c3d4-0000-4000-8000-000000000000',
      attemptsLeft: 4,
    };
    expect(apiErrorSchema.parse(error)).toEqual(error);
  });
});
