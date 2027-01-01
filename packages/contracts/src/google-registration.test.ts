import { describe, expect, it } from 'vitest';
import {
  apiErrorSchema,
  googleRegistrationResponseSchema,
  googleRegistrationSchema,
  parseGoogleRegistration,
} from './index.ts';

const step = {
  firstNames: '  Ana   María ',
  lastNames: ' Pérez  Rojas',
  ageDeclaration: 'adult',
  acceptLegal: true,
  locale: 'es',
};
const normalized = { ...step, firstNames: 'Ana María', lastNames: 'Pérez Rojas' };

describe('HU-CUE-020 · contrato del paso de primera vez', () => {
  it('HU-CUE-020 · normaliza los nombres, y el celular se puede omitir', () => {
    expect(parseGoogleRegistration(step)).toStrictEqual({ ok: true, data: normalized });
    const phone = '+59171234567';
    const data = { ...normalized, phone };
    expect(parseGoogleRegistration({ ...step, phone })).toStrictEqual({ ok: true, data });
  });

  it.each([{ role: 'admin' }, { email: 'ana@gmail.com' }, { password: 'luna verde de enero' }])(
    'HU-CUE-020 · rechaza un campo de más: %j',
    (extra) => {
      const fields = Object.keys(extra);
      const invalid = { ok: false, code: 'validation_failed', fields };
      expect(parseGoogleRegistration({ ...step, ...extra })).toEqual(invalid);
    },
  );

  it.each([
    [{ firstNames: 'Ana2' }, 'firstNames', 'name_digits'],
    [{ lastNames: undefined }, 'lastNames', 'name_required'],
    [{ lastNames: '  ' }, 'lastNames', 'name_required'],
    [{ phone: '+5917123' }, 'phone', 'phone_format'],
    [{ phone: '+591 71234567' }, 'phone', 'phone_format'],
    [{ phone: '' }, 'phone', 'phone_format'],
    [{ phone: null }, 'phone', 'phone_format'],
    [{ ageDeclaration: undefined }, 'ageDeclaration', 'age_required'],
    [{ acceptLegal: false }, 'acceptLegal', 'legal_required'],
  ])('HU-CUE-020 · %j trae un solo motivo para la app: %s, %s', (change, field, message) => {
    const { error } = googleRegistrationSchema.safeParse({ ...step, ...change });
    expect(error?.issues.map((issue) => [issue.path[0], issue.message])).toEqual([
      [field, message],
    ]);
  });

  it('HU-CUE-020 · la respuesta lleva solo si el perfil está completo', () => {
    const response = { profileComplete: true };
    expect(googleRegistrationResponseSchema.parse(response)).toEqual(response);
    expect(Object.keys(googleRegistrationResponseSchema.shape)).toEqual(['profileComplete']);
  });

  it.each(['phone_taken', 'profile_already_exists'])('HU-CUE-020 · %s es un código', (error) => {
    const request_id = 'a1b2c3d4-0000-4000-8000-000000000000';
    expect(apiErrorSchema.safeParse({ error, request_id }).success).toBe(true);
  });
});
