import { ServiceError } from '../../errors.ts';
import type { CaptchaVerifier } from '../../ports/services.ts';

const VERIFY_URL = 'https://challenges.cloudflare.com/turnstile/v0/siteverify';
const TIMEOUT_MS = 5_000;
// Fallas de la configuración o de Cloudflare, no de la ficha.
const OWN_ERRORS = [
  'missing-input-secret',
  'invalid-input-secret',
  'bad-request',
  'internal-error',
];

interface Verification {
  success?: unknown;
  'error-codes'?: unknown;
}

export function createCaptchaVerifier({
  secretKey,
  fetch: request = fetch,
}: {
  secretKey: string;
  fetch?: typeof fetch;
}): CaptchaVerifier {
  return {
    async verify(token, idempotencyKey) {
      let result: Verification | null;
      try {
        const response = await request(VERIFY_URL, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            secret: secretKey,
            response: token,
            idempotency_key: idempotencyKey,
          }),
          signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        result = (await response.json()) as Verification | null;
      } catch {
        throw new ServiceError('turnstile', 'unreachable');
      }
      if (result?.success === true) return true;
      const codes: unknown[] = Array.isArray(result?.['error-codes']) ? result['error-codes'] : [];
      const ownError = OWN_ERRORS.find((code) => codes.includes(code));
      if (ownError) throw new ServiceError('turnstile', ownError);
      if (result?.success !== false) throw new ServiceError('turnstile', 'invalid_response');
      return false;
    },
  };
}
