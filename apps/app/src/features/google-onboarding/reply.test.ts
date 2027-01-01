import type { ApiError } from '@katinails/contracts';
import { describe, expect, it } from 'vitest';
import { replyOf } from './reply.ts';

const reject = (error: ApiError['error'], details: Partial<ApiError> = {}) =>
  replyOf({ kind: 'rejected', error: { error, request_id: 'abc', ...details } });

describe('HU-CUE-020 · Qué ve la persona según la respuesta', () => {
  it.each([
    ['phone_taken', {}, { kind: 'phone_taken' }],
    ['email_taken', {}, { kind: 'email_taken' }],
    ['profile_already_exists', {}, { kind: 'already_done' }],
    ['rate_limited', { retryAfter: 40 }, { kind: 'rate_limited', seconds: 40 }],
    [
      'validation_failed',
      { fields: ['phone', 'lastNames', 'locale'] },
      { kind: 'form_rejected', requestId: 'abc', fields: ['lastNames', 'phoneNumber'] },
    ],
    ['validation_failed', {}, { kind: 'form_rejected', requestId: 'abc', fields: [] }],
    ['session_expired', {}, { kind: 'signed_out' }],
    ['unauthorized', {}, { kind: 'signed_out' }],
    ['internal_error', {}, { kind: 'failed', requestId: 'abc' }],
    ['request_in_progress', {}, { kind: 'failed', requestId: 'abc' }],
    ['forbidden', {}, { kind: 'failed', requestId: 'abc' }],
  ] as const)('HU-CUE-020 · %s con %j', (error, details, reply) => {
    expect(reject(error, details as Partial<ApiError>)).toEqual(reply);
  });

  it('HU-CUE-020 · sin un error de la API', () => {
    expect(replyOf({ kind: 'done', response: {}, requestId: null })).toEqual({ kind: 'done' });
    expect(replyOf({ kind: 'signed_out' })).toEqual({ kind: 'signed_out' });
    expect(replyOf({ kind: 'no_token' })).toEqual({ kind: 'failed' });
    expect(replyOf({ kind: 'unreachable' })).toEqual({ kind: 'unreachable' });
    expect(replyOf({ kind: 'unreadable' })).toEqual({ kind: 'failed' });
  });
});
