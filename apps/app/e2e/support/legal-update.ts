// Textos en portugués. cspell:ignore Primeira mudança
import type { Page } from '@playwright/test';
import { expect, mockApi, mockApiError, question, storeSession } from './register.ts';

export const PENDING = '**/rest/v1/my_pending_legal_documents*';
export const ACCEPTANCES = '**/functions/v1/api/legal-acceptances';
export const DESIGN = '/?design=flores&step=5';
export const LEGAL_UPDATE = `/legal-update?returnTo=${encodeURIComponent(DESIGN)}`;

const summaryOf = (name: string) => ({
  es: [`Primer cambio de ${name}`, `Segundo cambio de ${name}`],
  en: [`First change to ${name}`, `Second change to ${name}`],
  pt: [`Primeira mudança em ${name}`, `Segunda mudança em ${name}`],
});

export const TERMS = {
  document: 'terms',
  version: '3.1.0',
  effective_at: '2027-01-15T04:00:00+00:00',
  summary: summaryOf('3.1.0'),
};
export const PRIVACY = {
  ...TERMS,
  document: 'privacy',
  effective_at: '2027-02-01T04:00:00+00:00',
  summary: summaryOf('privacidad'),
};
export const NEWER_TERMS = { ...TERMS, version: '3.2.0', summary: summaryOf('3.2.0') };

export const mockPending = (page: Page, documents: unknown[]) =>
  mockApi(page, 200, documents, PENDING);
/** La respuesta trae lo aceptado. */
export const mockAccepted = (page: Page, documents = [TERMS]) =>
  mockApi(
    page,
    200,
    { documents: documents.map(({ document, version }) => ({ document, version })) },
    ACCEPTANCES,
  );
export const mockAcceptError = (page: Page, status: number, error: string, details = {}) =>
  mockApiError(page, status, error, details, ACCEPTANCES);

export const termsTitle = (page: Page) => question(page, 'Actualizamos nuestros Términos');
export const acceptTerms = (page: Page) =>
  page.getByRole('checkbox', { name: 'Acepto la nueva versión de los Términos y condiciones' });
export const acceptPrivacy = (page: Page) =>
  page.getByRole('checkbox', { name: 'Acepto la nueva versión de la Política de privacidad' });
export const submit = (page: Page) => page.getByRole('button', { name: 'Aceptar y seguir' });
export const later = (page: Page) => page.getByRole('button', { name: 'Ahora no' });

/** Abre la pantalla con la sesión de una clienta y esos documentos sin aceptar. */
export async function openLegalUpdate(page: Page, documents = [TERMS], path = LEGAL_UPDATE) {
  // El correo se verifica antes que los documentos.
  await mockApi(
    page,
    200,
    [{ email: 'ana@correo.com', email_verified_at: '2026-12-24T12:00:00Z' }],
    '**/rest/v1/profile_contacts*',
  );
  await mockPending(page, documents);
  await storeSession(page);
  await page.goto(path);
  await expect(page.getByRole('checkbox')).toHaveCount(documents.length);
}

/** Va a otra pantalla sin recargar la app. */
export const goInApp = (page: Page, path: string) =>
  page.evaluate((href) => {
    history.pushState(null, '', href);
  }, path);

/** Dos cuadros después, la pantalla ya muestra lo que hizo la última respuesta. */
export const settle = (page: Page) =>
  page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
