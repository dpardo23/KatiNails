import type { AccountRepository } from '../ports/repositories.ts';

type GoogleAccounts = Pick<AccountRepository, 'linkGoogle' | 'finishGoogle'>;
export type LinkGoogle = (
  google: Parameters<AccountRepository['linkGoogle']>[0],
) => Awaited<ReturnType<AccountRepository['linkGoogle']>>;

/** Vínculos con Google. En `steps` queda lo que se guardó: cada respuesta, y `finished`. */
export const inMemoryGoogle = (
  steps: string[],
  link: LinkGoogle,
  does: (operation: string) => Promise<void>,
): GoogleAccounts => ({
  linkGoogle: async (google) => {
    await does('linkGoogle');
    const found = link(google);
    steps.push(found?.state ?? 'none');
    return found;
  },
  finishGoogle: async () => {
    await does('finishGoogle');
    steps.push('finished');
  },
});
