import {
  emailVerificationResponseSchema,
  verificationCodeRequestSchema,
} from '@katinails/contracts';
import { sendForAccount } from '../../lib/session-command.ts';

const ENDPOINTS = {
  verify: { path: '/email-verifications', schema: emailVerificationResponseSchema },
  // Pide el código con un objeto vacío, y la respuesta es otro igual.
  resend: { path: '/email-verification-codes', schema: verificationCodeRequestSchema },
};
export type VerificationCommand = keyof typeof ENDPOINTS;

export const sendVerification = (
  command: VerificationCommand,
  body: string,
  key: string,
  accountId: string | undefined,
) => sendForAccount<object>({ ...ENDPOINTS[command], body, key }, accountId);
