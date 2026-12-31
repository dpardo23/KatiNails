import type { ApiError } from '@katinails/contracts';
import { describe, expect, it } from 'vitest';
import { replyOf } from './reply.ts';

const reject = (error: ApiError['error'], details: Partial<ApiError> = {}) =>
  replyOf({ kind: 'rejected', error: { error, request_id: 'abc', ...details } });

describe('HU-CUE-008 · Qué ve la persona según la respuesta', () => {
  it.each([
    ['legal_version_outdated', {}, { kind: 'outdated' }],
    ['rate_limited', { retryAfter: 40 }, { kind: 'rate_limited', seconds: 40 }],
    ['session_expired', {}, { kind: 'signed_out' }],
    ['unauthorized', {}, { kind: 'signed_out' }],
    ['internal_error', {}, { kind: 'failed', requestId: 'abc' }],
    ['forbidden', {}, { kind: 'failed', requestId: 'abc' }],
  ] as const)('HU-CUE-008 · %s con %j', (error, details, reply) => {
    expect(reject(error, details)).toEqual(reply);
  });

  it('HU-CUE-008 · sin un error de la API', () => {
    expect(replyOf({ kind: 'done', response: {}, requestId: null })).toEqual({ kind: 'done' });
    expect(replyOf({ kind: 'signed_out' })).toEqual({ kind: 'signed_out' });
    expect(replyOf({ kind: 'unreachable' })).toEqual({ kind: 'failed' });
    expect(replyOf({ kind: 'unreadable' })).toEqual({ kind: 'failed' });
  });
});
