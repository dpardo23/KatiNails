import { describe, expect, it } from 'vitest';
import {
  createResolver,
  findIssues,
  initialForm,
  type OnboardingFormValues,
  toGoogleRegistration,
} from './form.ts';

const ANA: OnboardingFormValues = {
  firstNames: 'Ana',
  lastNames: 'Pérez',
  phoneCountry: 'BO',
  phoneNumber: '7123-4567',
  ageDeclaration: 'adult',
  acceptLegal: true,
};

describe('HU-CUE-020 · Formulario del primer paso', () => {
  it('HU-CUE-020 · empieza con los nombres de Google y nada elegido', () => {
    expect(initialForm({ firstNames: 'Ana', lastNames: 'Pérez' })).toEqual({
      ...ANA,
      phoneNumber: '',
      ageDeclaration: '',
      acceptLegal: false,
    });
  });

  it('HU-CUE-020 · envía el celular con su país', () => {
    expect(toGoogleRegistration(ANA, 'es')).toEqual({
      firstNames: 'Ana',
      lastNames: 'Pérez',
      phone: '+59171234567',
      ageDeclaration: 'adult',
      acceptLegal: true,
      locale: 'es',
    });
    expect(
      toGoogleRegistration({ ...ANA, phoneCountry: 'PE', phoneNumber: '912 345 678' }, 'es').phone,
    ).toBe('+51912345678');
  });

  it.each(['', '  ', ' - '])('HU-CUE-020 · sin celular no va el campo: "%s"', (phoneNumber) => {
    const values = { ...ANA, phoneNumber };
    expect(JSON.stringify(toGoogleRegistration(values, 'es'))).not.toContain('phone');
    expect(findIssues(values)).toEqual({});
  });

  it.each([
    ['firstNames', '', 'name_required', []],
    ['firstNames', 'Ana3', 'name_digits', ['3']],
    ['lastNames', '', 'name_required', []],
    ['lastNames', 'Pérez!', 'name_symbols', ['!']],
    ['phoneNumber', '7123', 'phone_format', []],
    ['phoneNumber', '7123456x', 'phone_format', []],
    ['ageDeclaration', '', 'age_required', []],
    ['acceptLegal', false, 'legal_required', []],
  ] as const)('HU-CUE-020 · %s con "%s" da %s', (name, value, problem, details) => {
    expect(findIssues({ ...ANA, [name]: value })).toEqual({ [name]: { problem, details } });
  });

  it('HU-CUE-020 · el celular de otra cuenta sigue marcado hasta cambiarlo', () => {
    const known = { takenPhone: '+59171234567' };
    expect(findIssues(ANA, known)).toEqual({
      phoneNumber: { problem: 'phone_taken', details: [] },
    });
    expect(findIssues({ ...ANA, phoneNumber: '7123 4568' }, known)).toEqual({});
    expect(findIssues({ ...ANA, phoneNumber: '' }, known)).toEqual({});
  });

  it('HU-CUE-020 · lo que la API rechazó sigue marcado hasta cambiarlo', () => {
    const known = { rejected: { lastNames: 'Pérez' } };
    expect(findIssues(ANA, known)).toEqual({
      lastNames: { problem: 'field_rejected', details: [] },
    });
    expect(findIssues({ ...ANA, lastNames: 'Rojas' }, known)).toEqual({});
    // Cambiar solo el país también cambia el celular.
    const phone = { rejected: { phoneNumber: '+573012345678' } };
    const fromColombia = { ...ANA, phoneCountry: 'CO', phoneNumber: '3012345678' } as const;
    expect(findIssues(fromColombia, phone)).toHaveProperty('phoneNumber.problem', 'field_rejected');
    expect(findIssues({ ...fromColombia, phoneCountry: 'MX' }, phone)).toEqual({});
  });

  it('HU-CUE-020 · el formulario guarda el problema y sus partes', async () => {
    const resolve = (values: OnboardingFormValues) =>
      createResolver({})(values, undefined, { fields: {}, shouldUseNativeValidation: false });
    expect(await resolve(ANA)).toEqual({ values: ANA, errors: {} });
    expect(await resolve({ ...ANA, firstNames: 'Ana34' })).toEqual({
      values: {},
      errors: { firstNames: { type: 'name_digits', message: '3 4' } },
    });
  });
});
