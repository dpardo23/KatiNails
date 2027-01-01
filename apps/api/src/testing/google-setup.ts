import type { LinkedAccount } from '../ports/repositories.ts';
import type { GoogleIdentity } from '../ports/services.ts';
import { setUp } from './registration-setup.ts';

export const ID_TOKEN = 'token.de.google';
export const NONCE = 'nonce-en-claro';
const ACCOUNT_ID = 'cuenta-de-ana';
export const PREVIOUS_ID = 'cuenta-anterior';
export const IDENTITY: GoogleIdentity = {
  sub: '110169484474386276334',
  email: ' Ana.Perez+citas@Gmail.com ',
  emailVerified: true,
};

const email = 'ana.perez@gmail.com';
export const linked: LinkedAccount = { id: ACCOUNT_ID, email, state: 'linked', hasProfile: true };
/** La cuenta sin verificar que la base acaba de borrar. */
export const restarted: LinkedAccount = {
  id: PREVIOUS_ID,
  email,
  state: 'restarted',
  hasProfile: false,
};
/** Ya se reinició y falta el paso. Sin id, Auth todavía no creó la cuenta nueva. */
export const claimed = (id: string | null = ACCOUNT_ID): LinkedAccount => ({
  id,
  email,
  state: 'claimed',
  hasProfile: false,
});

/**
 * Lo necesario para entrar con Google. La base responde a cada vínculo con el siguiente de `links`,
 * y repite el último. `steps` son las operaciones, en orden.
 */
export function startGoogle(
  links: ReturnType<ReturnType<typeof setUp>['unitOfWork']['linkGoogle']>[],
  verify: () => Promise<GoogleIdentity | undefined> = () => Promise.resolve(IDENTITY),
) {
  const setup = setUp({ google: { verify } });
  const { unitOfWork, auth, post } = setup;
  const steps: string[] = [];
  unitOfWork.before = (operation) => {
    steps.push(operation);
  };
  auth.before = (operation) => {
    steps.push(operation);
  };
  auth.googleAccountId = ACCOUNT_ID;
  const received: unknown[] = [];
  unitOfWork.linkGoogle = (google) => {
    received.push(google);
    return links[Math.min(received.length, links.length) - 1];
  };
  const enter = (
    { ip = '10.1.1.1', key = crypto.randomUUID() }: { ip?: string; key?: string } = {},
    changes: object = {},
  ) =>
    post(
      '/sessions/google',
      { idToken: ID_TOKEN, nonce: NONCE, keepSession: false, ...changes },
      { key, headers: { 'CF-Connecting-IP': ip } },
    );
  const count = (step: string) => steps.filter((other) => other === step).length;
  return { ...setup, accountId: ACCOUNT_ID, enter, steps, received, count };
}
