import { parseGoogleRegistration } from '@katinails/contracts';
import { Hono } from 'hono';
import {
  createGoogleRegistration,
  GOOGLE_REGISTRATION_COMMAND,
  type GoogleRegistrationDependencies,
} from '../application/create-google-registration.ts';
import { command, readCommand, respondCommand } from './command.ts';
import type { ApiEnv } from './env.ts';
import { requireClient } from './session.ts';

export interface GoogleRegistrationRouteDependencies extends GoogleRegistrationDependencies {
  /** Acepta `x-forwarded-for`: solo en local. */
  trustForwardedFor: boolean;
}

/** La cuenta y su correo salen siempre de la sesión, nunca del cuerpo. */
export function googleRegistrationRoutes(dependencies: GoogleRegistrationRouteDependencies) {
  return new Hono<ApiEnv>().post(
    '/google-registrations',
    command(GOOGLE_REGISTRATION_COMMAND),
    async (c) => {
      const accountId = requireClient(c);
      const { data: form, ...request } = await readCommand(
        c,
        parseGoogleRegistration,
        dependencies.trustForwardedFor,
      );
      const registration = { ...request, form, accountId };
      return respondCommand(
        c,
        await createGoogleRegistration(dependencies, registration, c.get('trace')),
      );
    },
  );
}
