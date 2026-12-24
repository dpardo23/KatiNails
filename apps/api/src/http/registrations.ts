import { parseRegistration } from '@katinails/contracts';
import { Hono } from 'hono';
import {
  createRegistration,
  REGISTRATION_COMMAND,
  type RegistrationDependencies,
} from '../application/create-registration.ts';
import { command, readCommand, respondCommand } from './command.ts';
import type { ApiEnv } from './env.ts';

/** Origen de la app Android: el que Capacitor usa por defecto. */
const ANDROID_ORIGIN = 'https://localhost';

export interface RegistrationRouteDependencies extends RegistrationDependencies {
  /** Acepta `x-forwarded-for`: solo en local. */
  trustForwardedFor: boolean;
}

export function registrationRoutes(dependencies: RegistrationRouteDependencies) {
  return new Hono<ApiEnv>().post('/registrations', command(REGISTRATION_COMMAND), async (c) => {
    const { data: form, ...request } = await readCommand(
      c,
      parseRegistration,
      dependencies.trustForwardedFor,
    );
    const channel = c.req.header('origin') === ANDROID_ORIGIN ? 'android' : 'web';
    const response = await createRegistration(
      dependencies,
      { ...request, form, channel },
      c.get('trace'),
    );
    return respondCommand(c, response);
  });
}
