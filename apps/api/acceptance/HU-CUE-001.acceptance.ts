// Datos de los ejemplos. cspell:ignore Ñusta perez anaperez rios luciarios
import { randomUUID } from 'node:crypto';
import { expect, test } from 'vitest';
import { authUser } from './support/auth.ts';
import * as db from './support/database.ts';
import { readEdgeLogs } from './support/edge-logs.ts';
import {
  CREATED,
  INVALID,
  expectCreated,
  expectError,
  expectExample,
  expectRejected,
  expectNoAccount,
  expectOneAccount,
  expectRateLimited,
  newForm,
  register,
  registerOne,
  submit,
  uniqueDigits,
  uniqueIp,
  uniqueSuffix,
} from './support/registration.ts';

// Pruebas con varios registros seguidos o con cambios en la base.
const SLOW = { timeout: 60_000 };

// Crear cuenta con correo
test.fails('HU-CUE-001 · Registro completo', async () => {
  const suffix = uniqueSuffix();
  const email = `ana.perez.${suffix}@gmail.com`;
  const form = { ...newForm(), email: `Ana.Perez.${suffix}@Gmail.com` };
  const { accountId, session } = await register(form);
  const [user, account, requests] = await Promise.all([
    authUser(session.access_token),
    db.readAccount(accountId),
    db.countVerificationRequests(email),
    expectOneAccount(form),
  ]);
  expect(user).toEqual({ status: 200, id: accountId });
  expect(account.roles).toEqual(['client']);
  expect(account.profile).toEqual({
    status: 'active',
    first_names: 'Ana María',
    paternal_last_name: 'Pérez',
    maternal_last_name: 'Rojas',
    locale: 'es',
    email_verified_at: null,
    phone: form.phone,
    email,
  });
  expect(requests).toBe(1);
});

test.fails('HU-CUE-001 · Un solo apellido basta', async () => {
  await registerOne({ ...newForm(), maternalLastName: '' });
});

test.fails('HU-CUE-001 · Sin ningún apellido', async () => {
  await expectRejected({ ...newForm(), paternalLastName: '', maternalLastName: '' }, 'lastName');
});

for (const [firstNames, result] of [
  ['María José', CREATED],
  ['Ñusta', CREATED],
  ['Ana2', INVALID],
  ['Ana_María', INVALID],
  ['<b>Ana</b>', INVALID],
] as const) {
  test.fails(
    `HU-CUE-001 · Nombres y apellidos solo con letras, tildes, ñ y espacios · ${firstNames}`,
    async () => {
      await expectExample({ ...newForm(), firstNames }, result, 'firstNames');
    },
  );
}

test.fails('HU-CUE-001 · Correo de Gmail repetido con puntos y "+"', async () => {
  const suffix = uniqueSuffix();
  await register({ ...newForm(), email: `ana.perez.${suffix}@gmail.com` });
  const form = { ...newForm(), email: `anaperez${suffix}+salon@gmail.com` };
  expectError(await submit(form), 409, 'email_taken');
  await expectNoAccount(form);
});

test.fails('HU-CUE-001 · Correo repetido en otro dominio, distinto en mayúsculas', async () => {
  const suffix = uniqueSuffix();
  await register({ ...newForm(), email: `lucia${suffix}@hotmail.com` });
  const form = { ...newForm(), email: `Lucia${suffix}@Hotmail.com` };
  expectError(await submit(form), 409, 'email_taken');
});

test.fails('HU-CUE-001 · Los puntos solo se ignoran en Gmail', async () => {
  const suffix = uniqueSuffix();
  await register({ ...newForm(), email: `lucia.rios${suffix}@hotmail.com` });
  const form = { ...newForm(), email: `luciarios${suffix}@hotmail.com` };
  await registerOne(form);
});

test.fails('HU-CUE-001 · Celular de otra clienta', async () => {
  const { phone } = newForm();
  await register({ ...newForm(), phone });
  const form = { ...newForm(), phone };
  expectError(await submit(form), 409, 'phone_taken');
  await expectNoAccount({ email: form.email });
});

test.fails('HU-CUE-001 · Celular de una cuenta sin activar', async () => {
  const form = newForm();
  await db.createPendingAccount(form.phone);
  // Mismo estado y mismas claves que con cualquier celular repetido.
  expectError(await submit(form), 409, 'phone_taken');
});

test.fails('HU-CUE-001 · El celular del personal no cuenta como repetido', async () => {
  const { phone } = newForm();
  const { accountId } = await register({ ...newForm(), phone });
  await db.makeEmployee(accountId);
  const form = { ...newForm(), phone };
  await register(form);
  expect(await db.countAccounts(form)).toEqual({ users: 1, emails: 1, phones: 2 });
});

for (const [example, phone, result] of [
  ['+591 71234567', () => `+5917${uniqueDigits()}`, CREATED],
  ['+591 7123456', () => `+5917${uniqueDigits().slice(1)}`, INVALID],
  ['+591 712345678', () => `+5917${uniqueDigits()}8`, INVALID],
  ['+54 9 11 2345 6789', () => `+549112${uniqueDigits()}`, CREATED],
  ['71234567', () => `7${uniqueDigits()}`, INVALID],
] as const) {
  test.fails(`HU-CUE-001 · Celular según el país · ${example}`, async () => {
    await expectExample({ ...newForm(), phone: phone() }, result, 'phone');
  });
}

test.fails('HU-CUE-001 · Sin declarar la edad', async () => {
  await expectRejected({ ...newForm(), ageDeclaration: undefined }, 'ageDeclaration');
});

for (const [example, ageDeclaration] of [
  ['Soy mayor de 18 años', 'adult'],
  ['Tengo entre 14 y 18 años y mi representante legal me autoriza', 'minor_14_18'],
] as const) {
  test.fails(`HU-CUE-001 · Edad declarada · ${example}`, async () => {
    const { accountId } = await registerOne({ ...newForm(), ageDeclaration });
    const { acceptances } = await db.readAccount(accountId);
    expect(acceptances).toHaveLength(2);
    for (const row of acceptances) expect(row.age_declaration).toBe(ageDeclaration);
  });
}

test.fails('HU-CUE-001 · Sin aceptar los documentos', async () => {
  await expectRejected({ ...newForm(), acceptLegal: false }, 'acceptLegal');
});

test.fails('HU-CUE-001 · Registro de la aceptación', SLOW, async () => {
  const { accountId } = await register(newForm());
  const { acceptances } = await db.readAccount(accountId);
  const common = { version: '3.0.0', locale: 'es', recent: true };
  expect(acceptances).toMatchObject([
    { document: 'privacy', ...common },
    { document: 'terms', ...common },
  ]);
  for (const { document, device } of acceptances) {
    expect(Object.keys(device)).not.toHaveLength(0);
    const reasons = await db.tamperWithAcceptance(accountId, document);
    expect(reasons).toEqual([expect.any(String), expect.any(String)]);
    // El rechazo es de la base, no de una sentencia mal escrita.
    expect(reasons.join()).not.toMatch(/does not exist|syntax error/);
  }
  expect((await db.readAccount(accountId)).acceptances).toEqual(acceptances);
});

test.fails('HU-CUE-001 · Consentimientos opcionales sin marcar', async () => {
  const { accountId } = await registerOne(newForm());
  const { granted } = await db.readAccount(accountId);
  expect(granted).toEqual([]);
});

test.fails('HU-CUE-001 · Consentimiento otorgado al registrarse', async () => {
  const consents = { photos: false, promotions: true, health: false };
  const { accountId } = await register({ ...newForm(), consents });
  const { granted } = await db.readAccount(accountId);
  expect(granted).toEqual([{ type: 'promotions', recent: true }]);
});

for (const [example, password, result] of [
  ['luna verde de enero', () => 'luna verde de enero', CREATED],
  ['Ab1!', () => 'Ab1!', INVALID],
  ['ana12345', () => 'ana12345', INVALID],
  ['71234567xx', (phone: string) => `${phone.replace('+591', '')}xx`, INVALID],
  ['mi katinails favorito', () => 'mi katinails favorito', INVALID],
  ['(65 letras "a")', () => 'a'.repeat(65), INVALID],
] as const) {
  test.fails(`HU-CUE-001 · Contraseña · ${example}`, async () => {
    const email = `ana.${uniqueSuffix()}@correo.com`;
    const form = { ...newForm(), firstNames: 'Ana', email };
    await expectExample({ ...form, password: password(form.phone) }, result, 'password');
  });
}

test.fails('HU-CUE-001 · Idioma de la cuenta', async () => {
  const { accountId } = await register({ ...newForm(), locale: 'pt' });
  expect((await db.readAccount(accountId)).profile).toMatchObject({ locale: 'pt' });
});

test.fails('HU-CUE-001 · Doble envío con la misma llave', async () => {
  const form = newForm();
  const options = { key: randomUUID(), ip: uniqueIp() };
  const first = await submit(form, options);
  expectCreated(first, form);
  const second = await submit(form, options);
  expect(second.status).toBe(first.status);
  expect(second.body).toEqual(first.body);
  await expectOneAccount(form);
});

test.fails('HU-CUE-001 · Misma llave con otro contenido', async () => {
  const key = randomUUID();
  await register(newForm(), { key });
  const form = newForm();
  expectError(await submit(form, { key }), 409, 'idempotency_key_reused');
  await expectNoAccount(form);
});

test.fails('HU-CUE-001 · Falla al guardar el perfil', SLOW, async () => {
  const form = newForm();
  await db.whileContactFails(form.phone, async () => {
    expectError(await submit(form), 500, 'internal_error');
    await expectNoAccount(form);
  });
  await registerOne(form);
});

test.fails('HU-CUE-001 · Campos que nunca vienen del teléfono', async () => {
  await expectRejected({ ...newForm(), role: 'admin' }, 'role');
});

// Calidad y seguridad
test.fails('HU-CUE-001 · Sin token de Turnstile (RNF-ABU-001, regla 4)', async () => {
  // Sin el campo, vacío y más largo que el máximo de Cloudflare (2048 caracteres).
  const tokens = [undefined, '', 'X'.repeat(2049)];
  await Promise.all(
    tokens.map(async (turnstileToken) => {
      const form = { ...newForm(), turnstileToken };
      expectError(await submit(form), 400, 'captcha_failed');
      await expectNoAccount(form);
    }),
  );
});

test.fails('HU-CUE-001 · Límite por IP (RNF-ABU-001, regla 1)', SLOW, async () => {
  const ip = uniqueIp();
  for (let count = 1; count <= 5; count += 1) await register(newForm(), { ip });
  const form = newForm();
  expectRateLimited(await submit(form, { ip }));
  await expectNoAccount(form);
});

test.fails('HU-CUE-001 · Límite por correo (RNF-ABU-001, regla 1)', SLOW, async () => {
  const email = `ana.${uniqueSuffix()}@correo.com`;
  await register({ ...newForm(), email });
  expectError(await submit({ ...newForm(), email }), 409, 'email_taken');
  expectError(await submit({ ...newForm(), email }), 409, 'email_taken');
  expectRateLimited(await submit({ ...newForm(), email }));
});

test.fails('HU-CUE-001 · El error de duplicado no revela datos (RF-CUE-001, regla 4)', async () => {
  const existing = { ...newForm(), firstNames: 'Lucía', paternalLastName: 'Flores' };
  const { accountId } = await register(existing);
  const reply = await submit({ ...newForm(), email: existing.email });
  expectError(reply, 409, 'email_taken');
  const { phone, email } = existing;
  for (const secret of ['Lucía', 'Flores', phone, email, accountId]) {
    expect(reply.text).not.toContain(secret);
  }
});

test.fails('HU-CUE-001 · Respuesta recortada (RNF-SEG-001, regla 6)', async () => {
  const form = newForm();
  const reply = await submit(form);
  expectCreated(reply, form);
  // Los nombres de todas las claves, también las de la sesión.
  const keys = [...reply.text.matchAll(/"(\w+)":/g)].map(([, key]) => key);
  expect(keys).toContain('access_token');
  expect(keys.join(' ')).not.toMatch(/encrypted|hash|consent|audit/i);
});

// Lo que recibe Sentry no se puede observar en local: aquí se miran los registros y la auditoría.
test.fails('HU-CUE-001 · La contraseña no queda registrada (ADR-0055, punto 5)', async () => {
  const secret = randomUUID().replaceAll('-', '');
  const since = new Date(Date.now() - 1000);
  const created = await register({ ...newForm(), password: `luna ${secret}` });
  const requestId = String(created.requestId);
  const [logs, audit] = await Promise.all([
    readEdgeLogs(since, [requestId]),
    db.readAudit(created.accountId, secret),
  ]);
  expect(logs.requests).toHaveLength(1);
  expect(logs.raw).not.toContain(secret);
  expect(audit).toEqual({ requests: [requestId], leaks: 0 });
});

test.fails('HU-CUE-001 · Errores sin detalles internos (RNF-VAL-001, regla 4)', SLOW, async () => {
  const form = newForm();
  await db.whileContactFails(form.phone, async (exceptionText) => {
    const reply = await submit(form);
    expectError(reply, 500, 'internal_error');
    expect(reply.text).not.toContain(exceptionText);
    expect(reply.text).not.toMatch(/insert|select|profile|public\.|stack|\.ts\b/i);
  });
});

test.fails('HU-CUE-001 · Origen no permitido (RNF-SES-001, regla 6)', async () => {
  const form = newForm();
  const origin = 'https://otro-sitio.com';
  const reply = await submit(form, { origin });
  expectError(reply, 403, 'origin_not_allowed');
  // En local, Kong pone "*" en todas las respuestas; la API nunca debe nombrar ese origen.
  expect(reply.headers.get('access-control-allow-origin')).not.toBe(origin);
  await expectNoAccount(form);
  // Desde el origen de la app, el mismo formulario sí pasa.
  await register(form);
});

test.fails(
  'HU-CUE-001 · Tiempo de respuesta (RNF-BD-001, regla 3)',
  { timeout: 180_000 },
  async () => {
    const since = new Date(Date.now() - 1000);
    const requestIds: string[] = [];
    // El primero que no responde 201 corta la prueba.
    for (let count = 1; count <= 50; count += 1) {
      requestIds.push(String((await register(newForm())).requestId));
    }
    const { requests } = await readEdgeLogs(since, requestIds);
    expect(requests).toHaveLength(50);
    const own = requests.map((log) => log.duration_ms - log.external_ms).sort((a, b) => a - b);
    const p95 = own[Math.ceil(own.length * 0.95) - 1];
    expect(p95).toBeGreaterThan(0);
    expect(p95).toBeLessThan(300);
  },
);
