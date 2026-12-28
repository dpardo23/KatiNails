import { expect, field, hold, test, TURNSTILE } from './support/register.ts';
import {
  EMAIL,
  mockConfirmError,
  mockSent,
  NEW_PASSWORD,
  newPassword,
  repeated,
  REQUEST,
  saveButton,
  sendButton,
  sentText,
} from './support/recover.ts';
import { CODE, codeError, codeField } from './support/verify-email.ts';
import { observeVitals, simulatePhone } from './support/vitals.ts';

test('HU-CUE-006 · Rendimiento', async ({ page }, testInfo) => {
  await simulatePhone(page);
  await page.addInitScript(observeVitals);
  await mockSent(page);
  await mockConfirmError(page, 422, 'code_expired');
  // Turnstile llega tarde, cuando el formulario ya está a la vista.
  const release = await hold(page, TURNSTILE);
  await page.goto('/recover');
  await expect(page.getByText('Haciendo una comprobación de seguridad…')).toBeVisible();
  // Con las letras de la marca ya puestas.
  await page.evaluate(() => document.fonts.ready);
  const place = await sendButton(page).boundingBox();
  release();
  await expect(page.getByText('Comprobación de seguridad lista')).toBeVisible();
  expect(await sendButton(page).boundingBox()).toEqual(place);
  const { lcp } = await page.evaluate(() => window.vitals);

  await field(page, 'Correo').click();
  await page.keyboard.type(EMAIL, { delay: 60 });
  // La API tarda más de medio segundo: el cambio de paso ya no cuenta como respuesta al toque.
  const answer = await hold(page, REQUEST);
  await sendButton(page).click();
  await page.waitForTimeout(700);
  answer();
  await expect(sentText(page)).toBeVisible();
  await expect(codeField(page)).toBeFocused();
  await page.keyboard.type(CODE, { delay: 60 });
  await newPassword(page).click();
  await page.keyboard.type(NEW_PASSWORD, { delay: 60 });
  await page.getByRole('button', { name: 'Mostrar contraseña' }).click();
  await repeated(page).click();
  await page.keyboard.type(NEW_PASSWORD, { delay: 60 });
  await saveButton(page).click();
  await expect(codeError(page)).not.toBeEmpty();
  await page.waitForTimeout(500);

  const { cls, interactions } = await page.evaluate(() => window.vitals);
  const durations = Object.values(interactions);
  const inp = Math.max(...durations);
  const result = `LCP ${lcp.toFixed(0)} ms · INP ${String(inp)} ms (${String(durations.length)} interacciones) · CLS ${cls.toFixed(3)}`;
  testInfo.annotations.push({ type: 'medición', description: result });
  console.info(result);

  expect(durations.length).toBeGreaterThan(5);
  expect(lcp).toBeGreaterThan(0);
  expect(lcp).toBeLessThan(2000);
  expect(inp).toBeLessThan(200);
  expect(cls).toBeLessThan(0.1);
});
