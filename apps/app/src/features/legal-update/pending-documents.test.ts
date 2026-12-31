// cspell:ignore mudança
import { afterEach, describe, expect, it, vi } from 'vitest';
import { formatEffectiveDate, parsePendingDocuments } from './pending-documents.ts';

const row = (document: string, changes = {}) => ({
  document,
  version: '3.1.0',
  effective_at: '2027-01-15T04:00:00+00:00',
  summary: { es: ['Un cambio'], en: ['One change'], pt: ['Uma mudança'] },
  ...changes,
});

describe('HU-CUE-008 · Documentos pendientes', () => {
  it('HU-CUE-008 · los Términos van siempre primero', () => {
    const documents = parsePendingDocuments([row('privacy'), row('terms')]);
    expect(documents.map(({ document }) => document)).toEqual(['terms', 'privacy']);
  });

  it('HU-CUE-008 · sin filas no hay nada pendiente', () => {
    expect(parsePendingDocuments([])).toEqual([]);
  });

  it.each([
    ['nada', null],
    ['otro documento', [row('cookies')]],
    ['una fecha que no es fecha', [row('terms', { effective_at: 'mañana' })]],
    ['un idioma de menos', [row('terms', { summary: { es: [], en: [] } })]],
    ['un cambio que no es texto', [row('terms', { summary: { es: [1], en: [], pt: [] } })]],
  ])('HU-CUE-008 · rechaza %s', (_case, rows) => {
    expect(() => parsePendingDocuments(rows)).toThrow();
  });
});

describe('HU-CUE-008 · Fecha de vigencia', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it.each([
    ['es', '15 ene 2027'],
    ['en', 'Jan 15, 2027'],
    ['pt', '15 de jan. de 2027'],
  ] as const)('HU-CUE-008 · en %s, con el día de Bolivia', (locale, date) => {
    for (const machineZone of ['UTC', 'Asia/Tokyo', 'America/La_Paz']) {
      vi.stubEnv('TZ', machineZone);
      // En UTC ya es 16.
      expect(formatEffectiveDate('2027-01-16T02:00:00+00:00', locale)).toBe(date);
    }
  });
});
