import type { ApiErrorCode } from '@katinails/contracts';
import { describe, expect, it } from 'vitest';
import { noticeOf } from './notice.ts';

const notice = (error: ApiErrorCode, retryAfter?: number) =>
  noticeOf({ error, request_id: 'abc', retryAfter });

describe('HU-CUE-001 · Mensajes de un envío rechazado', () => {
  it('rate_limited lleva los segundos de espera', () => {
    expect(notice('rate_limited', 120)).toEqual({ kind: 'rate_limited', seconds: 120 });
  });

  it.each([
    ['captcha_failed', { kind: 'captcha_failed' }],
    ['request_in_progress', { kind: 'request_in_progress' }],
    ['idempotency_key_reused', { kind: 'request_changed' }],
    ['validation_failed', { kind: 'form_rejected', requestId: 'abc' }],
    ['internal_error', { kind: 'failed', requestId: 'abc' }],
    ['origin_not_allowed', { kind: 'failed', requestId: 'abc' }],
  ] as const)('%s muestra %j', (code, expected) => {
    expect(notice(code)).toEqual(expected);
  });
});
