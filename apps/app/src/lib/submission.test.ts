import type { ApiErrorCode } from '@katinails/contracts';
import type { Locale } from '@katinails/domain';
import { describe, expect, it, vi } from 'vitest';
import type { CommandFailure } from './api.ts';
import { Submission } from './submission.ts';

type SendOutcome = { kind: 'created' } | CommandFailure;

const created: SendOutcome = { kind: 'created' };
const rejected = (error: ApiErrorCode): SendOutcome => ({
  kind: 'rejected',
  error: { error, request_id: 'r1' },
});

function setup(...outcomes: SendOutcome[]) {
  const send = vi.fn<(body: string, key: string) => Promise<SendOutcome>>();
  for (const outcome of outcomes) send.mockResolvedValueOnce(outcome);
  const submission = new Submission(send);
  let tokens = 0;
  const submit = (form: string, locale: Locale = 'es') =>
    submission.submit({
      locale,
      compose: (token, sentLocale) =>
        sentLocale === 'es' ? `${form}|${token}` : `${form}|${token}|${sentLocale}`,
      nextToken: () => Promise.resolve(`t${String((tokens += 1))}`),
    });
  const sent = (index: number) => {
    const [body, key] = send.mock.calls[index] ?? [];
    return { body, key };
  };
  return { send, submission, submit, sent };
}

describe('HU-CUE-001 · Llave de cada envío', () => {
  it.each([
    { kind: 'unreachable' } as const,
    { kind: 'unreadable' } as const,
    rejected('internal_error'),
    rejected('request_in_progress'),
  ])('tras $kind, los mismos datos repiten la llave y el cuerpo', async (outcome) => {
    const { submit, sent } = setup(outcome, created);
    await submit('ana');
    await expect(submit('ana')).resolves.toEqual(created);
    expect(sent(0).body).toBe('ana|t1');
    expect(sent(1)).toEqual(sent(0));
  });

  it('con otros datos estrena llave y ficha', async () => {
    const { submit, sent } = setup({ kind: 'unreachable' }, created);
    await submit('ana');
    await submit('ana corregida');
    expect(sent(1).body).toBe('ana corregida|t2');
    expect(sent(1).key).not.toBe(sent(0).key);
  });

  it.each(['captcha_failed', 'email_taken', 'rate_limited', 'idempotency_key_reused'] as const)(
    'tras %s, el próximo envío estrena llave y ficha',
    async (code) => {
      const { submit, sent } = setup(rejected(code), created);
      await submit('ana');
      await submit('ana');
      expect(sent(1).body).toBe('ana|t2');
      expect(sent(1).key).not.toBe(sent(0).key);
    },
  );

  it('si al repetir la ficha ya se había usado, sigue con una nueva sin otro toque', async () => {
    const { send, submit, sent } = setup(
      rejected('internal_error'),
      rejected('captcha_failed'),
      created,
    );
    await submit('ana');
    await expect(submit('ana')).resolves.toEqual(created);
    expect(send).toHaveBeenCalledTimes(3);
    expect(sent(1)).toEqual(sent(0));
    expect(sent(2).body).toBe('ana|t2');
    expect(sent(2).key).not.toBe(sent(0).key);
  });

  it('una cuenta creada cuya sesión no se pudo abrir se pide con la misma llave', async () => {
    const { submit, sent } = setup(created, created);
    await submit('ana');
    await submit('ana');
    expect(sent(1)).toEqual(sent(0));
  });

  it('HU-CUE-004 · tras olvidar el intento, los mismos datos estrenan llave y ficha', async () => {
    const { submission, submit, sent } = setup(created, created);
    await submit('ana');
    submission.forget();
    await submit('ana');
    expect(sent(1).body).toBe('ana|t2');
    expect(sent(1).key).not.toBe(sent(0).key);
  });

  it('HU-GEN-007 · cambiar solo el idioma de la pantalla continúa el mismo intento', async () => {
    const { submission, submit, sent } = setup({ kind: 'unreachable' }, created);
    await submit('ana', 'es');
    await expect(submit('ana', 'en')).resolves.toEqual(created);
    expect(sent(1)).toEqual(sent(0));
    expect(submission.sentLocale).toBe('es');
  });

  it('HU-GEN-007 · con otros datos o tras un rechazo vale el idioma que se ve', async () => {
    const { submission, submit, sent } = setup(
      { kind: 'unreachable' },
      rejected('email_taken'),
      created,
    );
    await submit('ana', 'es');
    await submit('ana corregida', 'en');
    expect(sent(1).body).toBe('ana corregida|t2|en');
    await submit('ana corregida', 'pt');
    expect(sent(2).body).toBe('ana corregida|t3|pt');
    expect(submission.sentLocale).toBe('pt');
  });

  it('sin ficha de Turnstile no envía nada', async () => {
    const { send, submission } = setup();
    const compose = (token: string) => token;
    const outcome = submission.submit({
      locale: 'es',
      compose,
      nextToken: () => Promise.resolve(null),
    });
    await expect(outcome).resolves.toEqual({ kind: 'no_token' });
    expect(send).not.toHaveBeenCalled();
  });
});
