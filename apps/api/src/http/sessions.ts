import { parseSignIn } from '@katinails/contracts';
import { Hono } from 'hono';
import {
  createSession,
  SESSION_COMMAND,
  type SessionDependencies,
} from '../application/create-session.ts';
import { command, readCommand, respondCommand } from './command.ts';
import type { ApiEnv } from './env.ts';

export interface SessionRouteDependencies extends SessionDependencies {
  /** Acepta `x-forwarded-for`: solo en local. */
  trustForwardedFor: boolean;
}

export function sessionRoutes(dependencies: SessionRouteDependencies) {
  return new Hono<ApiEnv>().post('/sessions', command(SESSION_COMMAND), async (c) => {
    const { trustForwardedFor } = dependencies;
    const { data: form, ...request } = await readCommand(c, parseSignIn, trustForwardedFor);
    return respondCommand(
      c,
      await createSession(dependencies, { ...request, form }, c.get('trace')),
    );
  });
}
