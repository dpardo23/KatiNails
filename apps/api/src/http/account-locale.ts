import { parseAccountLocale } from '@katinails/contracts';
import { Hono } from 'hono';
import {
  type AccountLocaleDependencies,
  SAVE_LOCALE_COMMAND,
  saveLocale,
} from '../application/save-locale.ts';
import { ApiError } from '../errors.ts';
import { command, readCommand, respondCommand } from './command.ts';
import type { ApiEnv } from './env.ts';

export interface AccountLocaleRouteDependencies extends AccountLocaleDependencies {
  /** Acepta `x-forwarded-for`: solo en local. */
  trustForwardedFor: boolean;
}

/** Para clientas y personal. La cuenta sale siempre de la sesión, nunca del cuerpo. */
export function accountLocaleRoutes(dependencies: AccountLocaleRouteDependencies) {
  return new Hono<ApiEnv>().put('/account/locale', command(SAVE_LOCALE_COMMAND), async (c) => {
    const session = c.get('session');
    if (!session) throw new ApiError('unauthorized');
    const { data, ...request } = await readCommand(
      c,
      parseAccountLocale,
      dependencies.trustForwardedFor,
    );
    const change = { ...request, ...data, accountId: session.userId };
    return respondCommand(c, await saveLocale(dependencies, change, c.get('trace')));
  });
}
