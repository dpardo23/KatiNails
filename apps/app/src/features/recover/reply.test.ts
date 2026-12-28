import type { ApiError } from '@katinails/contracts';
import { describe, expect, it } from 'vitest';
import { replyOf } from './reply.ts';

const requestId = 'abc12300-0000-4000-8000-000000000000';
const rejected = (error: ApiError['error'], details: Partial<ApiError> = {}) =>
  replyOf({ kind: 'rejected', error: { error, request_id: requestId, ...details } });

describe('HU-CUE-006 · Qué significa cada respuesta', () => {
  it.each([
    ['code_invalid', { attemptsLeft: 4 }, { kind: 'code_invalid', attemptsLeft: 4 }],
    ['code_invalid', {}, { kind: 'failed', requestId }],
    ['code_expired', {}, { kind: 'code_unusable' }],
    ['code_attempts_exceeded', {}, { kind: 'code_unusable' }],
    ['resend_too_soon', { retryAfter: 30 }, { kind: 'too_soon', seconds: 30 }],
    ['rate_limited', { retryAfter: 600 }, { kind: 'rate_limited', seconds: 600 }],
    ['captcha_failed', {}, { kind: 'captcha_failed' }],
    ['validation_failed', { fields: ['password'] }, { kind: 'password_rejected' }],
    ['validation_failed', { fields: ['email'] }, { kind: 'form_rejected', requestId }],
    ['validation_failed', {}, { kind: 'form_rejected', requestId }],
    ['internal_error', {}, { kind: 'failed', requestId, isInternal: true }],
    ['request_in_progress', {}, { kind: 'failed', requestId }],
    ['not_found', {}, { kind: 'failed', requestId }],
  ] as const)('HU-CUE-006 · %s %j', (error, details, reply) => {
    expect(rejected(error, { ...details } as Partial<ApiError>)).toEqual(reply);
  });

  it('HU-CUE-006 · sin un rechazo de la API', () => {
    expect(replyOf({ kind: 'done', response: {}, requestId })).toEqual({ kind: 'done' });
    expect(replyOf({ kind: 'unreachable' })).toEqual({ kind: 'unreachable' });
    expect(replyOf({ kind: 'unreadable' })).toEqual({ kind: 'failed' });
    expect(replyOf({ kind: 'no_token' })).toEqual({ kind: 'captcha_unavailable' });
  });
});
