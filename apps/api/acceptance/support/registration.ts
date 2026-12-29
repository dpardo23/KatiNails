// cspell:ignore perez
import { randomInt, randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { callApi } from './api.ts';
import { countAccounts } from './database.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
const APP_ORIGIN = 'http://127.0.0.1:5173';
const USER_AGENT = 'Mozilla/5.0 (Android 16; Mobile; rv:145.0) Gecko/145.0 Firefox/145.0';

/** Texto que no se repite entre pruebas ni entre corridas, para los correos. */
export const uniqueSuffix = () => randomUUID().slice(0, 8);

/** IP única: así cada prueba tiene su propio límite. */
export const uniqueIp = () =>
  `10.${String(randomInt(256))}.${String(randomInt(256))}.${String(randomInt(1, 255))}`;

type Form = ReturnType<typeof newForm>;

/** Formulario válido, con un correo propio. */
export function newForm() {
  return {
    firstNames: 'Ana María',
    lastNames: 'Pérez Rojas',
    email: `ana.perez.${uniqueSuffix()}@gmail.com`,
    password: 'luna verde de enero',
    ageDeclaration: 'adult',
    acceptLegal: true,
    keepSession: false,
    locale: 'es',
    // La llave de prueba de Cloudflare acepta este token.
    turnstileToken: 'XXXX.DUMMY.TOKEN.XXXX',
  };
}

interface Reply {
  status: number;
  headers: Headers;
  text: string;
  body: unknown;
}

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return text;
  }
}

/** Envía un comando a la API como lo hace la app. */
export async function postCommand(
  path: string,
  body: object,
  headers: Record<string, string>,
  method: 'POST' | 'PUT' = 'POST',
): Promise<Reply> {
  const res = await callApi(path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      'User-Agent': USER_AGENT,
      Origin: APP_ORIGIN,
      ...headers,
    },
    body: JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, headers: res.headers, text, body: parseJson(text) };
}

/** Envía el formulario. Si no se indica otra cosa, con una llave y una IP nuevas. */
export function submit(
  form: object,
  options: { key?: string; ip?: string; origin?: string } = {},
): Promise<Reply> {
  const { key = randomUUID(), ip = uniqueIp(), origin = APP_ORIGIN } = options;
  return postCommand('/registrations', form, {
    'Idempotency-Key': key,
    Origin: origin,
    'X-Forwarded-For': ip,
    'CF-Connecting-IP': ip,
  });
}

interface Created {
  session: { access_token: string; refresh_token: string };
  accountId: string;
  email: string;
  emailVerified: boolean;
}

/** La respuesta es un registro correcto y no trae ninguna clave de más. */
export function expectCreated(reply: Reply, form: { email: string }): Created {
  expect(reply.status, reply.text).toBe(201);
  expect(reply.body).toStrictEqual({
    session: expect.objectContaining({
      access_token: expect.stringMatching(/./) as unknown,
      refresh_token: expect.stringMatching(/./) as unknown,
    }) as unknown,
    accountId: expect.stringMatching(UUID) as unknown,
    email: form.email.toLowerCase(),
    emailVerified: false,
  });
  return reply.body as Created;
}

/** Envía el formulario y exige un registro correcto. */
export async function register(
  form: Form,
  options?: Parameters<typeof submit>[1],
): Promise<Created & { requestId: string | null }> {
  const reply = await submit(form, options);
  return { ...expectCreated(reply, form), requestId: reply.headers.get('x-request-id') };
}

/** El texto de una respuesta para el mensaje de una falla: si trae una sesión, no se imprime. */
export const safeText = ({ text }: Reply) =>
  text.includes('access_token') ? 'La respuesta trae una sesión.' : text;

/** La respuesta es ese error y no trae ninguna clave de más. */
export function expectError(reply: Reply, status: number, code: string, extra: object = {}): void {
  expect(reply.status, safeText(reply)).toBe(status);
  const requestId = reply.headers.get('x-request-id');
  expect(requestId).toMatch(UUID);
  expect(reply.body).toStrictEqual({ error: code, request_id: requestId, ...extra });
}

/** La respuesta es un límite superado, con los segundos de espera (la ventana es de una hora). */
export function expectRateLimited(reply: Reply): void {
  expectError(reply, 429, 'rate_limited', { retryAfter: expect.any(Number) as unknown });
  const { retryAfter } = reply.body as { retryAfter: number };
  expect(Number.isInteger(retryAfter)).toBe(true);
  expect(retryAfter).toBeGreaterThan(0);
  expect(retryAfter).toBeLessThanOrEqual(3600);
}

/** La base tiene exactamente una cuenta con ese correo. */
export async function expectOneAccount(form: { email: string }): Promise<void> {
  expect(await countAccounts(form)).toEqual({ users: 1, emails: 1 });
}

/** La base no tiene ninguna cuenta con ese correo. */
export async function expectNoAccount(form: { email: string }): Promise<void> {
  expect(await countAccounts(form)).toEqual({ users: 0, emails: 0 });
}

/** Envía el formulario, exige un registro correcto y comprueba que la base tiene una sola cuenta. */
export async function registerOne(form: Form) {
  const created = await register(form);
  await expectOneAccount(form);
  return created;
}

/** Envía el formulario y exige un error de validación solo en ese campo, sin crear la cuenta. */
export async function expectRejected(
  form: { email: string; [name: string]: unknown },
  field: string,
): Promise<void> {
  expectError(await submit(form), 400, 'validation_failed', { fields: [field] });
  await expectNoAccount(form);
}

// Resultados de las tablas de ejemplos.
export const CREATED = 'cuenta creada';
export const INVALID = 'error de validación';

/** Un ejemplo de una tabla: la cuenta se crea, o el campo se rechaza y no queda ninguna cuenta. */
export async function expectExample(
  form: Form,
  result: typeof CREATED | typeof INVALID,
  field: string,
): Promise<void> {
  if (result === CREATED) await registerOne(form);
  else await expectRejected(form, field);
}
