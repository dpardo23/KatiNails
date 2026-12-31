import { describe, expect, test } from 'vitest';
import { DomainError } from './domain-error.ts';
import { assertLegalAccepted, LEGAL_DOCUMENTS, type LegalVersion } from './legal.ts';

const terms = (version: string): LegalVersion => ({ document: 'terms', version });
const privacy = (version: string): LegalVersion => ({ document: 'privacy', version });
const current = [terms('3.1.0'), privacy('3.0.0')];

describe('HU-CUE-008 · Regla para reservar o comprar (RF-CUE-005, regla 4)', () => {
  test.each([
    ['las dos vigentes aceptadas', current, [terms('3.1.0'), privacy('3.0.0')]],
    [
      'con la anterior en el historial',
      current,
      [terms('3.0.0'), terms('3.1.0'), privacy('3.0.0')],
    ],
    ['sin versiones publicadas, con los dos aceptados', [], [terms('3.0.0'), privacy('3.0.0')]],
  ])('HU-CUE-008 · Puede seguir: %s', (_case, versions, accepted) => {
    expect(() => {
      assertLegalAccepted({ current: versions, accepted });
    }).not.toThrow();
  });

  test.each([
    ['Términos en la versión anterior', current, [terms('3.0.0'), privacy('3.0.0')], ['terms']],
    [
      'los dos documentos nuevos',
      [terms('3.1.0'), privacy('3.1.0')],
      [terms('3.0.0'), privacy('3.0.0')],
      ['terms', 'privacy'],
    ],
    ['ninguna aceptación', current, [], ['terms', 'privacy']],
    ['nunca aceptó y no hay versiones publicadas', [], [], ['terms', 'privacy']],
    [
      'un solo documento publicado y el otro nunca aceptado',
      [terms('3.1.0')],
      [terms('3.1.0')],
      ['privacy'],
    ],
    [
      'vigentes repetidas y en otro orden',
      [privacy('3.0.0'), terms('3.1.0'), privacy('3.0.0')],
      [],
      ['terms', 'privacy'],
    ],
    ['el mismo número en otro documento', current, [privacy('3.1.0'), privacy('3.0.0')], ['terms']],
  ])('HU-CUE-008 · Falta aceptar: %s', (_case, versions, accepted, documents) => {
    const check = () => {
      assertLegalAccepted({ current: versions, accepted });
    };
    expect(check).toThrow(DomainError);
    expect(check).toThrow(
      expect.objectContaining({
        code: 'legal_acceptance_required',
        message: 'legal_acceptance_required',
        documents,
      }),
    );
  });

  test('HU-CUE-008 · Documentos que se aceptan', () => {
    expect(LEGAL_DOCUMENTS).toEqual(['terms', 'privacy']);
  });
});
