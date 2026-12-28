import { parsePasswordReset, parsePasswordResetRequest } from '@katinails/contracts';
import { Hono } from 'hono';
import {
  CONFIRM_RESET_COMMAND,
  confirmPasswordReset,
  type PasswordResetDependencies,
  REQUEST_RESET_COMMAND,
  requestPasswordReset,
} from '../application/reset-password.ts';
import { command, readCommand, respondCommand } from './command.ts';
import type { ApiEnv } from './env.ts';

export interface PasswordResetRouteDependencies extends PasswordResetDependencies {
  /** Acepta `x-forwarded-for`: solo en local. */
  trustForwardedFor: boolean;
}

export function passwordResetRoutes(dependencies: PasswordResetRouteDependencies) {
  const { trustForwardedFor } = dependencies;
  return new Hono<ApiEnv>()
    .post('/password-resets', command(REQUEST_RESET_COMMAND), async (c) => {
      const { data: form, ...request } = await readCommand(
        c,
        parsePasswordResetRequest,
        trustForwardedFor,
      );
      return respondCommand(
        c,
        await requestPasswordReset(dependencies, { ...request, form }, c.get('trace')),
      );
    })
    .post('/password-resets/confirm', command(CONFIRM_RESET_COMMAND), async (c) => {
      const { data: form, ...request } = await readCommand(
        c,
        parsePasswordReset,
        trustForwardedFor,
      );
      return respondCommand(
        c,
        await confirmPasswordReset(dependencies, { ...request, form }, c.get('trace')),
      );
    });
}
