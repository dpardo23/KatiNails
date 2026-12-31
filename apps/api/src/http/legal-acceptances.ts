import { parseLegalAcceptances } from '@katinails/contracts';
import { Hono } from 'hono';
import {
  ACCEPT_LEGAL_COMMAND,
  acceptLegal,
  type LegalAcceptanceDependencies,
} from '../application/accept-legal.ts';
import { command, readCommand, respondCommand } from './command.ts';
import type { ApiEnv } from './env.ts';
import { requireClient } from './session.ts';

export interface LegalAcceptanceRouteDependencies extends LegalAcceptanceDependencies {
  /** Acepta `x-forwarded-for`: solo en local. */
  trustForwardedFor: boolean;
}

/** La cuenta sale siempre de la sesión, nunca del cuerpo. */
export function legalAcceptanceRoutes(dependencies: LegalAcceptanceRouteDependencies) {
  return new Hono<ApiEnv>().post('/legal-acceptances', command(ACCEPT_LEGAL_COMMAND), async (c) => {
    const accountId = requireClient(c);
    const { data, ...request } = await readCommand(
      c,
      parseLegalAcceptances,
      dependencies.trustForwardedFor,
    );
    const acceptance = { ...request, ...data, accountId };
    return respondCommand(c, await acceptLegal(dependencies, acceptance, c.get('trace')));
  });
}
