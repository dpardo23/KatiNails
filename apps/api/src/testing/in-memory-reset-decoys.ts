import type { CodeAttempts, ResetDecoyRepository } from '../ports/repositories.ts';

const LIFETIME_MS = 10 * 60 * 1000;

export type Decoys = Record<string, Omit<CodeAttempts, 'now'>>;

/** Intentos de los correos sin cuenta. `store` es el de la transacción en curso. */
export function inMemoryResetDecoys(
  store: () => { resetDecoys: Decoys },
  now: () => Date,
  does: (operation: string) => Promise<void>,
): ResetDecoyRepository {
  return {
    lock: async (bucket) => {
      await does('lockDecoy');
      const decoy = store().resetDecoys[bucket];
      return decoy && { ...decoy, now: now() };
    },
    restart: async (bucket) => {
      await does('restartDecoy');
      const expiresAt = new Date(now().getTime() + LIFETIME_MS);
      store().resetDecoys[bucket] = { attempts: 0, expiresAt };
    },
    setAttempts: async (bucket, attempts) => {
      await does('setDecoyAttempts');
      const decoy = store().resetDecoys[bucket];
      if (decoy) decoy.attempts = attempts;
    },
    deleteExpired: async () => {
      await does('deleteExpiredDecoys');
      const state = store();
      const active = Object.entries(state.resetDecoys).filter(
        ([, { expiresAt }]) => expiresAt > now(),
      );
      state.resetDecoys = Object.fromEntries(active);
    },
  };
}
