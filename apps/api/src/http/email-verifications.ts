import { parseEmailVerification, parseVerificationCodeRequest } from '@katinails/contracts';
import { Hono } from 'hono';
import {
  type EmailVerificationDependencies,
  REQUEST_CODE_COMMAND,
  requestVerificationCode,
  VERIFY_EMAIL_COMMAND,
  verifyEmail,
} from '../application/verify-email.ts';
import { command, readCommand, respondCommand } from './command.ts';
import type { ApiEnv } from './env.ts';
import { requireClient } from './session.ts';

export interface EmailVerificationRouteDependencies extends EmailVerificationDependencies {
  /** Acepta `x-forwarded-for`: solo en local. */
  trustForwardedFor: boolean;
}

/** La cuenta sale siempre de la sesión, nunca del cuerpo. */
export function emailVerificationRoutes(dependencies: EmailVerificationRouteDependencies) {
  const { trustForwardedFor } = dependencies;
  return new Hono<ApiEnv>()
    .post('/email-verifications', command(VERIFY_EMAIL_COMMAND), async (c) => {
      const accountId = requireClient(c);
      const { data, ...request } = await readCommand(c, parseEmailVerification, trustForwardedFor);
      const verification = { ...request, ...data, accountId };
      return respondCommand(c, await verifyEmail(dependencies, verification, c.get('trace')));
    })
    .post('/email-verification-codes', command(REQUEST_CODE_COMMAND), async (c) => {
      const accountId = requireClient(c);
      const request = await readCommand(c, parseVerificationCodeRequest, trustForwardedFor);
      return respondCommand(
        c,
        await requestVerificationCode(dependencies, { ...request, accountId }, c.get('trace')),
      );
    });
}
