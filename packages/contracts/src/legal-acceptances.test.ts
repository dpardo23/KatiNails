import { describe, expect, it } from 'vitest';
import { parseLegalAcceptances } from './index.ts';

const terms = { document: 'terms', version: '3.1.0' };
const privacy = { document: 'privacy', version: '10.0.12' };
const invalid = (...fields: string[]) => ({ ok: false, code: 'validation_failed', fields });

describe('HU-CUE-008 · contrato', () => {
  it.each([[[terms]], [[privacy, terms]]])('HU-CUE-008 · acepta %j', (documents) => {
    expect(parseLegalAcceptances({ documents })).toEqual({ ok: true, data: { documents } });
  });

  it.each([
    ['sin documentos', undefined],
    ['lista vacía', []],
    ['documento repetido', [terms, { ...terms, version: '3.2.0' }]],
    ['documento desconocido', [{ ...terms, document: 'cookies' }]],
    ['campo de más en un documento', [{ ...terms, acceptedAt: '2020-01-01T00:00:00.000Z' }]],
  ])('HU-CUE-008 · rechaza: %s', (_case, documents) => {
    expect(parseLegalAcceptances({ documents })).toEqual(invalid('documents'));
  });

  it.each([undefined, '', '3.1', 'v3.1.0', '3.1.0\n', '3.1.0-beta', `3.1.${'0'.repeat(20)}`])(
    'HU-CUE-008 · rechaza la versión %j',
    (version) => {
      expect(parseLegalAcceptances({ documents: [{ ...terms, version }] })).toEqual(
        invalid('documents'),
      );
    },
  );

  it('HU-CUE-008 · un campo de más en la raíz se rechaza', () => {
    expect(parseLegalAcceptances({ documents: [terms], userId: 'otra' })).toEqual(
      invalid('userId'),
    );
  });
});
