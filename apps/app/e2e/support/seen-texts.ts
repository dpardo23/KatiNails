import type { Page } from '@playwright/test';

declare global {
  interface Window {
    seenTexts: string[];
  }
}

/** Anota todo lo que se dibuja fuera de la cabecera, aunque dure un instante. */
export async function watchTexts(page: Page) {
  await page.addInitScript(() => {
    window.seenTexts = [];
    new MutationObserver((mutations) => {
      for (const { addedNodes } of mutations) {
        for (const node of addedNodes) {
          const within = node instanceof Element ? node : node.parentElement;
          if (within?.closest('#root')) window.seenTexts.push(node.textContent ?? '');
        }
      }
    }).observe(document, { childList: true, subtree: true });
  });
}

export const seenTexts = async (page: Page) =>
  (await page.evaluate(() => window.seenTexts)).join('\n');
