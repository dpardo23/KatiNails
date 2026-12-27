import AxeBuilder from '@axe-core/playwright';
import { expect, type Locator, type Page } from '@playwright/test';

export async function expectNoAxeProblems(page: Page) {
  // Sin esto mediría el contraste de un aviso a medio aparecer.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations.map(({ id, nodes }) => ({ id, nodes: nodes.map((n) => n.html) }))).toEqual([]);
}

/** Alto que responde al toque: en una casilla, el de su fila. */
export function shortTargets() {
  const controls = document.querySelectorAll<HTMLElement>('a, button, input:not([hidden]), select');
  return Array.from(controls, (control) => {
    const isChoice = control.matches('[type=checkbox], [type=radio]');
    const target = isChoice ? control.closest('label') : control;
    return { html: control.outerHTML.slice(0, 80), height: target?.offsetHeight ?? 0 };
  }).filter(({ height }) => height < 44);
}

/** Lo que se sale por un lado. El recorte de la página lo escondería del ancho total. */
export const outsideWidth = (page: Page) =>
  page.evaluate(() => {
    const content = document.querySelectorAll('header *, form :is(h1, p, a, label, input, button)');
    return Array.from(content)
      .filter((element) => {
        const { left, right, width } = element.getBoundingClientRect();
        return width > 1 && (left < -1 || right > window.innerWidth + 1);
      })
      .map((element) => element.outerHTML.slice(0, 80));
  });

export async function boxOf(locator: Locator) {
  const box = await locator.boundingBox();
  if (!box) throw new Error('El elemento no se ve.');
  return box;
}

/** Tamaños de letra de todo texto que se ve, en rem. */
export function textSizes() {
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize);
  const texts = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  const sizes = new Set<number>();
  while (texts.nextNode()) {
    const parent = texts.currentNode.parentElement;
    if (!texts.currentNode.nodeValue?.trim() || !parent?.checkVisibility()) continue;
    sizes.add(parseFloat(getComputedStyle(parent).fontSize) / rem);
  }
  return [...sizes];
}
