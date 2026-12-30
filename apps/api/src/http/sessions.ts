import { parseGoogleSignIn, parseSignIn } from '@katinails/contracts';
import { Hono } from 'hono';
import {
  createGoogleSession,
  GOOGLE_SESSION_COMMAND,
  type GoogleSessionDependencies,
} from '../application/create-google-session.ts';
import {
  createSession,
  SESSION_COMMAND,
  type SessionDependencies,
} from '../application/create-session.ts';
import { command, readCommand, respondCommand } from './command.ts';
import type { ApiEnv } from './env.ts';

export interface SessionRouteDependencies extends SessionDependencies, GoogleSessionDependencies {
  /** Acepta `x-forwarded-for`: solo en local. */
  trustForwardedFor: boolean;
}

export function sessionRoutes(dependencies: SessionRouteDependencies) {
  const { trustForwardedFor } = dependencies;
  return new Hono<ApiEnv>()
    .post('/sessions', command(SESSION_COMMAND), async (c) => {
      const { data: form, ...request } = await readCommand(c, parseSignIn, trustForwardedFor);
      return respondCommand(
        c,
        await createSession(dependencies, { ...request, form }, c.get('trace')),
      );
    })
    .post('/sessions/google', command(GOOGLE_SESSION_COMMAND), async (c) => {
      const { data: form, ...request } = await readCommand(c, parseGoogleSignIn, trustForwardedFor);
      return respondCommand(
        c,
        await createGoogleSession(dependencies, { ...request, form }, c.get('trace')),
      );
    });
}
