// cspell:ignore senha você pediu
import type { EmailVerificationPayload } from '@katinails/domain';
import { describe, expect, it } from 'vitest';
import { createDispatchApp } from './dispatch-app.ts';
import { createEmailCodes } from './email-codes.ts';
import { ServiceError } from './errors.ts';
import type { Mail } from './ports/mailer.ts';
import type { PendingEvent, PendingEvents } from './ports/pending-events.ts';
import type { RequestLog } from './ports/services.ts';

const NONCE = 'ab'.repeat(32);
const ID = 7;
const EMAIL = 'ana@correo.com';
const CODE = '048291';
const codes = createEmailCodes('llave secreta de prueba');

interface Row extends PendingEvent {
  nonce: string;
  closed?: string | null;
  isReplaced?: boolean;
}

async function verificationPayload(
  changes: Partial<Record<keyof EmailVerificationPayload, unknown>> = {},
) {
  return {
    accountId: 'cuenta-1',
    email: EMAIL,
    locale: 'es',
    codeId: 'code-1',
    sealedCode: await codes.seal('email_verification', 'code-1', EMAIL, CODE),
    expiresAt: new Date(Date.now() + 60_000).toISOString(),
    ...changes,
  };
}

/** La función con un solo evento en una base en memoria, que lo bloquea como la real. */
function setUp(payload: Record<string, unknown>, event = 'email_verification_requested') {
  const row: Row = { event, payload, nonce: NONCE };
  const mails: Mail[] = [];
  const lines: string[] = [];
  const reports: RequestLog[] = [];
  const failures: { mail?: Error; close?: Error } = {};
  let locked = false;

  /** Una transacción: toma la fila si nadie la tiene, y la suelta al terminar. */
  async function run<T>(work: (events: PendingEvents) => Promise<T>): Promise<T> {
    const taken: Row[] = [];
    try {
      return await work({
        readNonce: (id) =>
          Promise.resolve(id === ID && row.closed === undefined ? row.nonce : undefined),
        take: (id, nonce) => {
          const isPending = id === ID && row.closed === undefined && nonce === row.nonce;
          if (!isPending || locked) return Promise.resolve(undefined);
          locked = true;
          taken.push(row);
          return Promise.resolve(row);
        },
        isReplaced: () => Promise.resolve(row.isReplaced === true),
        close: (_id, discardReason) => {
          if (failures.close) return Promise.reject(failures.close);
          row.closed = discardReason;
          return Promise.resolve();
        },
      });
    } finally {
      if (taken.length > 0) locked = false;
    }
  }
  const app = createDispatchApp({
    codes,
    outbox: { run },
    mailer: {
      send: async (mail) => {
        await Promise.resolve();
        if (failures.mail) throw failures.mail;
        mails.push(mail);
      },
    },
    writeLog: (line) => lines.push(line),
    reporter: {
      report: (log) => {
        reports.push(log);
        return Promise.resolve();
      },
    },
    runInBackground: (task) => {
      void task;
    },
  });

  async function post(body: unknown = { outbox_id: ID, dispatch_nonce: NONCE }) {
    const res = await app.request('/outbox-dispatch', {
      method: 'POST',
      body: typeof body === 'string' ? body : JSON.stringify(body),
    });
    return { status: res.status, text: await res.text() };
  }
  const logCodes = () => lines.map((line) => (JSON.parse(line) as RequestLog).code);
  return { row, mails, lines, reports, failures, post, logCodes };
}

const ACCEPTED = { status: 202, text: '{}' };

describe('HU-CUE-002 · envío del código', () => {
  it.each([
    [
      'es',
      'Tu código de Katinails',
      'Tu código es 048291. Vence en 10 min. Si no creaste una cuenta en Katinails, ignora este correo. Nunca te pediremos este código',
    ],
    [
      'en',
      'Your Katinails code',
      'Your code is 048291. It expires in 10 min. If you didn’t create a Katinails account, ignore this email. We’ll never ask you for this code',
    ],
    ['pt', 'Seu código da Katinails', 'Seu código é 048291. '],
    ['fr', 'Tu código de Katinails', 'Tu código es 048291. '],
  ])('HU-CUE-002 · idioma "%s"', async (locale, subject, start) => {
    const { mails, row, post } = setUp(await verificationPayload({ locale }));
    expect(await post()).toEqual(ACCEPTED);
    expect(mails).toMatchObject([{ to: EMAIL, subject, idempotencyKey: 'outbox-7-code-1' }]);
    expect(mails[0]?.text.startsWith(start)).toBe(true);
    expect(mails[0]?.text.match(/\d{6}/g)).toEqual([CODE]);
    expect(row.closed).toBeNull();
  });

  it('HU-CUE-002 · dos llamadas a la vez y una repetida envían un solo correo', async () => {
    const { mails, post, logCodes } = setUp(await verificationPayload());
    const replies = await Promise.all([post(), post()]);
    expect([...replies, await post()]).toEqual([ACCEPTED, ACCEPTED, ACCEPTED]);
    expect(mails).toHaveLength(1);
    expect(logCodes().sort()).toEqual(['ignored', 'ignored', 'sent']);
  });

  it('HU-CUE-002 · una llamada falsa en curso no frena la legítima', async () => {
    const { mails, post, logCodes } = setUp(await verificationPayload());
    const fake = { outbox_id: ID, dispatch_nonce: 'cd'.repeat(32) };
    await Promise.all([post(fake), post(), post(fake)]);
    expect(mails).toHaveLength(1);
    expect(logCodes().sort()).toEqual(['ignored', 'ignored', 'sent']);
  });

  it.each([
    ['otro valor', { outbox_id: ID, dispatch_nonce: 'cd'.repeat(32) }],
    ['otra fila', { outbox_id: 8, dispatch_nonce: NONCE }],
    ['un valor corto', { outbox_id: ID, dispatch_nonce: 'ab' }],
    ['un valor que no es hexadecimal', { outbox_id: ID, dispatch_nonce: 'zz'.repeat(32) }],
    ['un id en texto', { outbox_id: '7', dispatch_nonce: NONCE }],
    ['un id con decimales', { outbox_id: 7.5, dispatch_nonce: NONCE }],
    ['un id fuera de rango', { outbox_id: 2 ** 53, dispatch_nonce: NONCE }],
    ['sin datos', null],
    ['un texto que no es JSON', '{'],
    ['un cuerpo enorme', { outbox_id: ID, dispatch_nonce: NONCE, extra: 'x'.repeat(2000) }],
  ])('HU-CUE-002 · una llamada con %s responde igual y no hace nada', async (_case, body) => {
    const { mails, row, reports, post, logCodes } = setUp(await verificationPayload());
    expect(await post(body)).toEqual(ACCEPTED);
    expect(logCodes()).toEqual(['ignored']);
    expect([mails, reports, row.closed]).toEqual([[], [], undefined]);
  });
});

describe('HU-CUE-002 · eventos que se cierran sin enviar', () => {
  it.each([
    ['code_missing', { sealedCode: undefined, codeId: undefined, expiresAt: undefined }],
    ['code_missing', { email: undefined }],
    ['code_expired', { expiresAt: new Date().toISOString() }],
    ['code_expired', { expiresAt: 'mañana' }],
    ['code_unreadable', { codeId: 'code-2' }],
    ['code_unreadable', { sealedCode: '%' }],
    ['code_unreadable', { email: 'otra@correo.com' }],
  ])('HU-CUE-002 · %s: %o', async (reason, changes) => {
    const { mails, row, post, logCodes } = setUp(await verificationPayload(changes));
    expect(await post()).toEqual(ACCEPTED);
    expect(mails).toEqual([]);
    expect(row.closed).toBe(reason);
    expect(logCodes()).toEqual([reason]);
  });

  it('HU-CUE-002 · un código ya reemplazado por otro no se envía', async () => {
    const { mails, row, reports, post, logCodes } = setUp(await verificationPayload());
    row.isReplaced = true;
    expect(await post()).toEqual(ACCEPTED);
    expect([mails, reports, row.closed]).toEqual([[], [], 'code_replaced']);
    expect(logCodes()).toEqual(['code_replaced']);
  });

  it('HU-CUE-002 · solo un código que no se abre va al panel de errores', async () => {
    const expired = setUp(await verificationPayload({ expiresAt: new Date().toISOString() }));
    const unreadable = setUp(await verificationPayload({ sealedCode: '%' }));
    await Promise.all([expired.post(), unreadable.post()]);
    expect(expired.reports).toEqual([]);
    expect(unreadable.reports).toMatchObject([{ failures: [{ stage: 'open_code' }] }]);
  });
});

describe('HU-CUE-002 · eventos que quedan pendientes', () => {
  it('HU-CUE-002 · si el correo falla, se registra y el siguiente intento lo envía', async () => {
    const { mails, row, reports, failures, post } = setUp(await verificationPayload());
    failures.mail = new ServiceError('mail', '429');
    expect(await post()).toEqual(ACCEPTED);
    expect(row.closed).toBeUndefined();
    expect(reports).toMatchObject([
      {
        command: 'outbox_dispatch',
        status: 202,
        code: 'internal_error',
        failures: [{ stage: 'dispatch', name: 'ServiceError', code: 'mail:429' }],
      },
    ]);
    delete failures.mail;
    await post();
    expect(mails).toHaveLength(1);
  });

  it('HU-CUE-002 · si no se pudo marcar, el reintento lleva la misma llave', async () => {
    const { mails, failures, post } = setUp(await verificationPayload());
    failures.close = new Error('sin base');
    await post();
    delete failures.close;
    await post();
    expect(new Set(mails.map((mail) => mail.idempotencyKey)).size).toBe(1);
  });

  it('HU-CUE-002 · un tipo de evento desconocido se registra y no se descarta', async () => {
    const { row, reports, post } = setUp({ email: EMAIL }, 'otro_evento');
    expect(await post()).toEqual(ACCEPTED);
    expect(row.closed).toBeUndefined();
    expect(reports).toMatchObject([
      { code: 'unknown_event', failures: [{ name: 'UnknownEvent', code: 'otro_evento' }] },
    ]);
  });

  it('HU-CUE-002 · el registro no lleva datos personales, el código ni el valor de un uso', async () => {
    const { lines, reports, failures, post } = setUp(await verificationPayload());
    failures.mail = new Error(`rechazado ${EMAIL} ${CODE}`);
    await post();
    delete failures.mail;
    await post();
    expect(lines).toHaveLength(2);
    const written = lines.join() + JSON.stringify(reports);
    for (const secret of [EMAIL, CODE, NONCE]) expect(written).not.toContain(secret);
  });
});

describe('HU-CUE-006 · envío del código para recuperar la contraseña', () => {
  const EVENT = 'password_reset_requested';
  const resetPayload = async (locale: string) =>
    verificationPayload({
      locale,
      sealedCode: await codes.seal('password_reset', 'code-1', EMAIL, CODE),
    });

  it.each([
    [
      'es',
      'Tu código para recuperar la contraseña',
      'Tu código es 048291. Vence en 10 min. Si no lo pediste, ignora este correo. Nunca te pediremos este código',
    ],
    [
      'en',
      'Your code to reset your password',
      'Your code is 048291. It expires in 10 min. If you didn’t request it, ignore this email. We’ll never ask you for this code',
    ],
    [
      'pt',
      'Seu código para recuperar a senha',
      'Seu código é 048291. Ele vence em 10 min. Se você não pediu este código, ignore este email. Nunca pediremos este código a você',
    ],
  ])('HU-CUE-006 · idioma "%s"', async (locale, subject, text) => {
    const { mails, row, post } = setUp(await resetPayload(locale), EVENT);
    expect(await post()).toEqual(ACCEPTED);
    expect(mails).toEqual([{ to: EMAIL, subject, text, idempotencyKey: 'outbox-7-code-1' }]);
    expect(row.closed).toBeNull();
  });

  it('HU-CUE-006 · un código de un tipo no se envía como el del otro', async () => {
    const crossed = [setUp(await verificationPayload(), EVENT), setUp(await resetPayload('es'))];
    for (const { mails, row, post } of crossed) {
      expect(await post()).toEqual(ACCEPTED);
      expect([mails, row.closed]).toEqual([[], 'code_unreadable']);
    }
  });
});
