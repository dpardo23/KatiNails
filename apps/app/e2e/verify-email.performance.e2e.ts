import { expect, hold, test } from './support/register.ts';
import {
  CODE,
  codeError,
  codeField,
  mockVerified,
  mockVerifyError,
  notice,
  openDialog,
  openSignedIn,
  success,
} from './support/verify-email.ts';
import { observeVitals, simulatePhone } from './support/vitals.ts';

for (const path of ['/', '/register']) {
  test(`HU-CUE-002 · Rendimiento en ${path}`, async ({ page }, testInfo) => {
    await simulatePhone(page);
    await page.addInitScript(observeVitals);
    // El aviso llega tarde, cuando la página ya está a la vista.
    const release = await hold(page, '**/rest/v1/profile_contacts*');
    await openSignedIn(page, path);
    const heading = page.getByRole('heading', { level: 1 });
    await expect(heading).toBeVisible();
    await page.waitForTimeout(500);
    const before = await heading.boundingBox();
    release();
    await expect(notice(page)).toBeVisible();
    await page.waitForTimeout(500);
    expect(await heading.boundingBox()).toEqual(before);

    await openDialog(page);
    await mockVerifyError(page, 422, 'code_invalid', { attemptsLeft: 4 });
    await codeField(page).pressSequentially('111111', { delay: 60 });
    await expect(codeError(page)).not.toBeEmpty();
    await mockVerified(page);
    await codeField(page).pressSequentially(CODE, { delay: 60 });
    await expect(success(page)).toBeVisible();
    await page.waitForTimeout(500);

    const { cls, interactions } = await page.evaluate(() => window.vitals);
    const durations = Object.values(interactions);
    const inp = Math.max(...durations);
    const result = `INP ${String(inp)} ms (${String(durations.length)} interacciones) · CLS ${cls.toFixed(3)}`;
    testInfo.annotations.push({ type: 'medición', description: result });
    console.info(result);
    expect(durations.length).toBeGreaterThan(5);
    expect(inp).toBeLessThan(200);
    expect(cls).toBeLessThan(0.1);
  });
}
