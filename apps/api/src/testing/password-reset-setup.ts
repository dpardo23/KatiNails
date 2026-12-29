import { SESSION_COMMAND } from '../application/create-session.ts';
import { createSecrets } from '../secrets.ts';
import { lastPayload, newAccount } from './email-verification-setup.ts';
import { SECRET_KEY, setUp } from './registration-setup.ts';

export const EMAIL = 'ana.perez@gmail.com';
export const UNKNOWN_EMAIL = 'nadie@correo.com';
export const NEW_PASSWORD = 'sol de mayo en la plaza';

/** Una cuenta registrada y lo necesario para recuperar su contraseña. */
export async function startReset() {
  const setup = setUp();
  const { accountId } = await newAccount(setup);
  const { unitOfWork, auth, codes, post } = setup;

  const send = (path: string, body: object, key: string) =>
    post(path, { turnstileToken: `ficha-${key}`, ...body }, { key });
  const request = (email = EMAIL, key: string = crypto.randomUUID()) =>
    send('/password-resets', { email }, key);
  /** Envía el código con una contraseña válida, si `changes` no dice otra cosa. */
  const confirm = (changes: object, key: string = crypto.randomUUID()) =>
    send('/password-resets/confirm', { email: EMAIL, password: NEW_PASSWORD, ...changes }, key);
  /** Pide un código y lo abre como lo haría el envío. */
  const askCode = async () => {
    await request();
    const { codeId, email, sealedCode } = lastPayload(setup);
    return codes.open('password_reset', codeId, email, sealedCode);
  };

  const failures = await createSecrets(SECRET_KEY).bucket(SESSION_COMMAND, 'email', EMAIL);
  const password = () => auth.users.get(accountId)?.password;
  /** Los intentos que guarda el código de la cuenta. */
  const attempts = () => unitOfWork.state.resetCodes[accountId]?.attempts;
  return { ...setup, setup, accountId, request, confirm, askCode, failures, password, attempts };
}
