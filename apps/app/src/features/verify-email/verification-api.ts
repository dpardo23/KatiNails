import {
  emailVerificationResponseSchema,
  verificationCodeRequestSchema,
} from '@katinails/contracts';
import { type CommandOutcome, isSessionOver } from '../../lib/api.ts';
import { sendWithSession } from '../../lib/session-command.ts';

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
  let forgetSession: (accessToken: string) => void;
  try {
    const session = await import('../../lib/session.ts');
    ({ forgetSession } = session);
    accessToken = await session.readAccessToken();
  } catch {
    return { kind: 'unreachable' };
  }
  if (accessToken === undefined) return { kind: 'signed_out' };
  const { outcome, accessToken: lastToken } = await sendWithSession<object>(
    { ...ENDPOINTS[command], body, key },
    accessToken,
  );
  // Si quedara guardada, "/login" devolvería a la persona sin dejarla entrar.
  if (isSessionOver(outcome)) forgetSession(lastToken);
  return outcome;
}
