import {
  emailVerificationResponseSchema,
  verificationCodeRequestSchema,
} from '@katinails/contracts';
import { type CommandOutcome, sendCommand } from '../../lib/api.ts';

/** `signed_out`: ya no hay sesión en este dispositivo. */
export type VerificationOutcome = CommandOutcome<object> | { kind: 'signed_out' };

const ENDPOINTS = {
  verify: { path: '/email-verifications', schema: emailVerificationResponseSchema },
  // Pide el código con un objeto vacío, y la respuesta es otro igual.
  resend: { path: '/email-verification-codes', schema: verificationCodeRequestSchema },
};
export type VerificationCommand = keyof typeof ENDPOINTS;

/** Envía el comando con la sesión de la clienta. */
export async function sendVerification(
  command: VerificationCommand,
  body: string,
  key: string,
): Promise<VerificationOutcome> {
  let accessToken: string | undefined;
  try {
    const { readAccessToken } = await import('../../lib/session.ts');
    accessToken = await readAccessToken();
  } catch {
    return { kind: 'unreachable' };
  }
  if (accessToken === undefined) return { kind: 'signed_out' };
  return sendCommand<object>({ ...ENDPOINTS[command], body, key, accessToken });
}
