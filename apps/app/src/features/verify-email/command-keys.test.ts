import type { ApiError } from '@katinails/contracts';
import { describe, expect, it } from 'vitest';
import { CommandKeys } from './command-keys.ts';

const rejected = (error: ApiError['error']) => ({
  kind: 'rejected',
  error: { error, request_id: 'abc' },
});

describe('HU-CUE-002 · Llave de cada envío', () => {
  it.each([
    [{ kind: 'unreachable' }],
    [{ kind: 'unreadable' }],
    [{ kind: 'signed_out' }],
    [rejected('internal_error')],
    [rejected('request_in_progress')],
    [rejected('session_expired')],
    [rejected('unauthorized')],
  ])('el mismo código repite la llave después de %j', (outcome) => {
    const keys = new CommandKeys();
    const key = keys.keyFor('482913');
    keys.settle(outcome);
    expect(keys.keyFor('482913')).toBe(key);
  });

  it.each([[{ kind: 'done' }], [rejected('code_invalid')], [rejected('rate_limited')]])(
    'estrena llave después de %j',
    (outcome) => {
      const keys = new CommandKeys();
      const key = keys.keyFor('482913');
      keys.settle(outcome);
      expect(keys.keyFor('482913')).not.toBe(key);
    },
  );

  it('otro código estrena llave', () => {
    const keys = new CommandKeys();
    const key = keys.keyFor('482913');
    keys.settle({ kind: 'unreachable' });
    expect(keys.keyFor('111111')).not.toBe(key);
  });
});
