import {
  accept,
  acceptLegal,
  continueEmpty,
  expect,
  field,
  fillForm,
  nextButton,
  openRegister,
  question,
  reachEmail,
  reachFinish,
  reachPassword,
  skipCode,
  submitButton,
  test,
  watchRegistrations,
} from './support/register.ts';

test.beforeEach(async ({ page }) => {
  await openRegister(page);
});

test('HU-CUE-001 · Botón desactivado sin aceptar', async ({ page }) => {
  await reachFinish(page);
  await expect(submitButton(page)).toBeDisabled();
  await accept(page);
  await expect(submitButton(page)).toBeEnabled();
});

test('HU-CUE-001 · Casillas sin marcar por defecto', async ({ page }) => {
  await reachFinish(page);
  await expect(page.getByRole('radio')).toHaveCount(2);
  await expect(page.getByRole('checkbox')).toHaveCount(2);
  for (const choice of await page.getByRole('radio').or(page.getByRole('checkbox')).all()) {
    await expect(choice).not.toBeChecked();
  }
});

test('HU-CUE-001 · La edad es un grupo obligatorio', async ({ page }) => {
  await reachFinish(page);
  const age = page.getByRole('group', { name: 'Tu edad' });
  await expect(age).not.toHaveAttribute('role');
  for (const choice of await age.getByRole('radio').all()) {
    await expect(choice).toHaveJSProperty('required', true);
  }
});

test('HU-CUE-001 · Enlaces a los documentos', async ({ page, context }) => {
  await reachFinish(page);
  await page.getByRole('radio', { name: 'Soy mayor de 18 años' }).check();
  for (const [name, path] of [
    [/Términos y condiciones/, '/terms'],
    [/Política de privacidad/, '/privacy'],
  ] as const) {
    const link = page.getByRole('link', { name });
    await expect(link).toHaveAttribute('href', path);
    const [opened] = await Promise.all([context.waitForEvent('page'), link.click()]);
    await expect(opened).toHaveURL(path);
    await opened.close();
  }
  await expect(acceptLegal(page)).not.toBeChecked();
  await expect(page.getByRole('radio', { name: 'Soy mayor de 18 años' })).toBeChecked();
});

test('HU-CUE-001 · Una pregunta por pantalla', async ({ page }) => {
  await expect(page.getByRole('list', { name: 'Crea tu cuenta, paso 1 de 4' })).toBeVisible();
  await expect(question(page, '¿Cómo te llamas?')).toBeVisible();
  await field(page, 'Nombres').fill('Ana');
  await field(page, 'Apellidos').fill('Pérez');
  await page.keyboard.press('Enter');
  await expect(question(page, '¿Cuál es tu correo?')).toBeVisible();
  await expect(field(page, 'Correo')).toBeFocused();
  await page.keyboard.type('ana@correo.com');

  // "Atrás", el de la pantalla y el del teléfono, conserva lo escrito.
  await page.getByRole('button', { name: 'Atrás' }).click();
  await expect(field(page, 'Nombres')).toHaveValue('Ana');
  await nextButton(page).click();
  await expect(question(page, 'Crea tu contraseña')).toBeVisible();
  await page.goBack();
  await expect(question(page, '¿Cómo te llamas?')).toBeVisible();
  await expect(field(page, 'Apellidos')).toHaveValue('Pérez');
});

test('HU-CUE-001 · Al recargar vuelve a la primera pregunta', async ({ page }) => {
  await reachPassword(page);
  await expect(page).toHaveURL('/register?step=password');
  await page.reload();
  await expect(question(page, '¿Cómo te llamas?')).toBeVisible();
  await expect(page).toHaveURL('/register');
});

test('HU-CUE-001 · Con un dato mal no avanza', async ({ page }) => {
  await field(page, 'Nombres').fill('Ana2');
  await nextButton(page).click();
  const nameError = page.locator('#firstNames-error');
  await expect(nameError).toHaveText('El nombre no puede llevar números. Quita el 2');
  await expect(nameError.locator('svg')).toBeVisible();
  await expect(nameError.locator('p')).toHaveCSS('color', 'oklch(0.47 0.156 25)'); // --color-danger
  await expect(page.locator('#lastNames-error')).toHaveText('Escribe tus apellidos');
  await expect(field(page, 'Nombres')).toBeFocused();

  // El error se quita al corregir, sin salir del campo.
  await page.keyboard.press('End');
  await page.keyboard.press('Backspace');
  await expect(nameError).toBeEmpty();
  await field(page, 'Apellidos').fill('Pérez');
  await nextButton(page).click();
  await expect(question(page, '¿Cuál es tu correo?')).toBeVisible();
  await continueEmpty(page, '#email-error');
  await expect(page.locator('#email-error')).toHaveText('Escribe tu correo');
  await expect(field(page, 'Correo')).toBeFocused();
});

test('HU-CUE-001 · Sin elegir la edad no se envía', async ({ page }) => {
  const sent = watchRegistrations(page);
  await reachFinish(page);
  await accept(page);
  await submitButton(page).click();
  await expect(page.locator('#ageDeclaration-error')).toHaveText('Elige una opción de edad');
  await expect(page.getByRole('radio').first()).toBeFocused();
  expect(sent).toHaveLength(0);
});

test('HU-CUE-001 · El check aparece al dejar un campo bien escrito', async ({ page }) => {
  const check = page.locator('div:has(> #firstNames) > svg.pop');
  await field(page, 'Nombres').fill('Ana');
  await expect(check).toHaveCount(0);
  await field(page, 'Apellidos').focus();
  await expect(check).toBeVisible();
  await field(page, 'Nombres').fill('Ana2');
  await expect(check).toHaveCount(0);
});

for (const [label, id, value, message] of [
  ['Nombres', 'firstNames', 'Ana2', 'El nombre no puede llevar números. Quita el 2'],
  ['Nombres', 'firstNames', 'Ana@', 'El nombre no puede llevar símbolos. Quita @'],
  ['Nombres', 'firstNames', '<b>', 'El nombre no puede llevar símbolos. Quita < y >'],
  ['Apellidos', 'lastNames', 'Pérez_', 'El apellido no puede llevar símbolos. Quita _'],
  ['Correo', 'email', 'ana.correo.com', 'Al correo le falta la @'],
  ['Correo', 'email', 'ana@correo', 'Revisa el final del correo: falta algo como .com'],
] as const) {
  test(`HU-CUE-001 · El error dice qué está mal: ${value}`, async ({ page }) => {
    if (id === 'email') await reachEmail(page);
    const error = page.locator(`#${id}-error`);
    await field(page, label).fill(value);
    await expect(error).toBeEmpty();
    await field(page, label).blur();
    await expect(error).toHaveText(message);
  });
}

test('HU-CUE-001 · El error se actualiza con lo que se escribe', async ({ page }) => {
  await field(page, 'Nombres').fill('Ana2');
  await field(page, 'Apellidos').focus();
  await field(page, 'Nombres').fill('Ana25');
  await expect(page.locator('#firstNames-error')).toHaveText(/Quita el 2 y 5$/);
  await field(page, 'Nombres').fill('Ana');
  await expect(page.locator('#firstNames-error')).toBeEmpty();
});

test('HU-CUE-001 · Un error corregido se va aunque no llegue a animarse', async ({ page }) => {
  await page.evaluate(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync('.reveal { transition: none !important; }');
    document.adoptedStyleSheets.push(sheet);
  });
  await field(page, 'Nombres').fill('Ana2');
  await field(page, 'Nombres').blur();
  await expect(page.locator('#firstNames-error')).toHaveText(/Quita el 2$/);
  await field(page, 'Nombres').fill('Ana');
  await expect(page.locator('#firstNames-error')).toBeEmpty();
});

test('HU-CUE-001 · Límite de letras', async ({ page }) => {
  const names = field(page, 'Nombres');
  const limit = page.locator('#firstNames-limit');
  await expect(limit).toHaveRole('status');
  await names.fill('a'.repeat(39));
  await expect(page.getByText('39 de 50')).toHaveCount(0);
  await names.fill('a'.repeat(45));
  await expect(page.getByText('45 de 50')).toBeVisible();
  await expect(limit).toBeEmpty();
  await names.pressSequentially('b'.repeat(8));
  await expect(names).toHaveValue('a'.repeat(45) + 'b'.repeat(5));
  await expect(limit).toHaveText('Llegaste al máximo de 50 letras');
});

test('HU-CUE-001 · Un pincel pinta la línea con cada paso', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const steps = page.getByRole('list', { name: /^Crea tu cuenta, paso/ });
  const tip = page.getByTestId('progress-tip');
  const tipX = async () => (await tip.boundingBox())?.x ?? 0;
  const expectStep = async (name: string) => {
    // Ni la línea ni el pincel ensanchan la página.
    expect(await page.evaluate(() => window.innerWidth)).toBe(page.viewportSize()?.width);
    await expect(steps.locator('[aria-current=step]')).toHaveText(name);
  };
  await expectStep('Nombre');
  const first = await tipX();
  await reachEmail(page);
  await expectStep('Correo');
  await expect.poll(tipX).toBeGreaterThan(first);
  const second = await tipX();
  await page.getByRole('button', { name: 'Atrás' }).click();
  await expectStep('Nombre');
  await expect.poll(tipX).toBeCloseTo(first, 0);
  await reachFinish(page);
  await expectStep('Final');
  await expect(steps.locator('[data-reached=true] svg')).toHaveCount(3);
  await expect.poll(tipX).toBeGreaterThan(second);
});

test('HU-CUE-001 · El foco de un campo es un solo anillo café', async ({ page }) => {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const names = field(page, 'Nombres');
  await names.focus();
  await expect(names).toHaveCSS('outline-color', 'rgba(0, 0, 0, 0)');
  // El color llega un cuadro después, aun con movimiento reducido.
  await expect(async () => {
    const { border, shadow } = await names.evaluate((input) => {
      const style = getComputedStyle(input);
      return { border: style.borderTopColor, shadow: style.boxShadow };
    });
    const colors = shadow.match(/(?:oklch|rgba?)\([^)]*\)/g) ?? [];
    expect(colors.filter((color) => color !== 'rgba(0, 0, 0, 0)')).toEqual([border]);
  }).toPass();
});

test.describe('HU-CUE-001 · Mantener sesión iniciada', () => {
  const keepSession = 'Mantener sesión iniciada';
  const places = () => ({
    permanent: localStorage.getItem('katinails.session') !== null,
    temporary: sessionStorage.getItem('katinails.session') !== null,
  });

  test('sin marcar en el navegador: dura hasta cerrarlo', async ({ page }) => {
    await fillForm(page);
    await expect(page.getByRole('checkbox', { name: keepSession })).not.toBeChecked();
    await submitButton(page).click();
    await skipCode(page);
    await expect(page).toHaveURL('/');
    expect(await page.evaluate(places)).toEqual({ permanent: false, temporary: true });
  });

  test('marcada en la app instalada: queda guardada', async ({ page }) => {
    await page.addInitScript(() => {
      const original = window.matchMedia.bind(window);
      window.matchMedia = (query) =>
        original(query.includes('display-mode: standalone') ? 'all' : query);
    });
    await page.reload();
    await fillForm(page);
    await expect(page.getByRole('checkbox', { name: keepSession })).toBeChecked();
    await submitButton(page).click();
    await skipCode(page);
    await expect(page).toHaveURL('/');
    expect(await page.evaluate(places)).toEqual({ permanent: true, temporary: false });
  });
});
