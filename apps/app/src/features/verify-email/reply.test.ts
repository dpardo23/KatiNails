import type { ApiError } from '@katinails/contracts';
import { describe, expect, it } from 'vitest';
import { replyOf } from './reply.ts';

const reject = (error: ApiError['error'], details: Partial<ApiError> = {}) =>
  replyOf({ kind: 'rejected', error: { error, request_id: 'abc', ...details } });

describe('HU-CUE-002 · Qué ve la persona según la respuesta', () => {
  it.each([
    ['email_already_verified', {}, { kind: 'already_verified' }],
    ['code_invalid', { attemptsLeft: 4 }, { kind: 'code_invalid', attemptsLeft: 4 }],
    ['code_invalid', {}, { kind: 'failed', requestId: 'abc' }],
    ['code_expired', {}, { kind: 'code_unusable' }],
    ['code_attempts_exceeded', {}, { kind: 'code_unusable' }],
    ['resend_too_soon', { retryAfter: 30 }, { kind: 'too_soon', seconds: 30 }],
    ['rate_limited', { retryAfter: 900 }, { kind: 'rate_limited', seconds: 900 }],
    ['unauthorized', {}, { kind: 'signed_out' }],
    ['session_expired', {}, { kind: 'signed_out' }],
    ['internal_error', {}, { kind: 'failed', requestId: 'abc' }],
    ['origin_not_allowed', {}, { kind: 'failed', requestId: 'abc' }],
  ] as const)('%s con %j', (error, details, reply) => {
    expect(reject(error, details)).toEqual(reply);
  });

  it('sin un error de la API', () => {
    expect(replyOf({ kind: 'done', response: {}, requestId: null })).toEqual({ kind: 'done' });
    expect(replyOf({ kind: 'unreachable' })).toEqual({ kind: 'unreachable' });
    expect(replyOf({ kind: 'signed_out' })).toEqual({ kind: 'signed_out' });
    expect(replyOf({ kind: 'unreadable' })).toEqual({ kind: 'failed' });
  });
});
