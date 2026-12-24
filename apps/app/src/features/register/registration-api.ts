import { type RegistrationResponse, registrationResponseSchema } from '@katinails/contracts';
import { type CommandFailure, sendCommand } from '../../lib/api.ts';

export type SendOutcome =
  /** `requestId` identifica la solicitud en los registros de la API. */
  | { kind: 'created'; response: RegistrationResponse; requestId: string | null }
  /** Sin respuesta, la cuenta pudo crearse o no. */
  | CommandFailure;

export type SendRegistration = (body: string, key: string) => Promise<SendOutcome>;

export const sendRegistration: SendRegistration = async (body, key) => {
  const path = '/registrations';
  const outcome = await sendCommand({ path, body, key, schema: registrationResponseSchema });
  return outcome.kind === 'done' ? { ...outcome, kind: 'created' } : outcome;
};
