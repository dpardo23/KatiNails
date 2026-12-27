import type { EmailVerificationPayload } from '@katinails/domain';
import { form, sessionOf, setUp } from './registration-setup.ts';

export const KEY = 'a1b2c3d4-0000-4000-8000-000000000000';
export const SECOND_MS = 1000;

export type Setup = ReturnType<typeof setUp>;
export type Account = Awaited<ReturnType<typeof newAccount>>;

/** Una cuenta recién registrada, con su sesión. */
export async function newAccount(setup: Setup, changes: Partial<typeof form> = {}) {
  const { accountId } = (await setup.submit({ ...form, ...changes })).body as { accountId: string };
  const headers = sessionOf(accountId);
  return {
    accountId,
    verify: (code: string, key?: string) =>
      setup.post('/email-verifications', { code }, { headers, ...(key && { key }) }),
    requestCode: (key?: string) =>
      setup.post('/email-verification-codes', {}, { headers, ...(key && { key }) }),
    /** El último código que se le envió. */
    sentCode: () => {
      const { codeId, email, sealedCode } = lastPayload(setup);
      return setup.codes.open('email_verification', codeId, email, sealedCode);
    },
  };
}

export function lastPayload({ unitOfWork }: Setup): EmailVerificationPayload {
  const event = unitOfWork.state.events.at(-1);
  if (!event) throw new Error('no se envió ningún código');
  return event.payload;
}

/** Un código distinto del correcto. Cada `step` da uno diferente. */
export const wrong = (code: string, step = 1) =>
  String((Number(code) + step) % 1_000_000).padStart(6, '0');

export async function start(changes?: Partial<typeof form>) {
  const setup = setUp();
  const ana = await newAccount(setup, changes);
  return { ...setup, setup, ana, code: await ana.sentCode() };
}

export const logged = ({ lines }: Setup) =>
  lines.map((line) => (JSON.parse(line) as { code: string }).code);
