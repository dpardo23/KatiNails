import {
  type ApiError,
  apiErrorSchema,
  type RegistrationResponse,
  registrationResponseSchema,
} from '@katinails/contracts';

const REGION = 'sa-east-1';
const TIMEOUT_MS = 30_000;

export type SendOutcome =
  | { kind: 'created'; response: RegistrationResponse }
  | { kind: 'rejected'; error: ApiError }
  /** No hubo respuesta: la cuenta pudo crearse o no. */
  | { kind: 'unreachable' }
  /** Respondió algo que no es de la API, por ejemplo la página de error de la red. */
  | { kind: 'unreadable' };

export type SendRegistration = (body: string, key: string) => Promise<SendOutcome>;

async function readJson(response: Response): Promise<unknown> {
  try {
    return await response.json();
  } catch {
    return undefined;
  }
}

export const sendRegistration: SendRegistration = async (body, key) => {
  let response: Response;
  try {
    response = await fetch(`${import.meta.env.VITE_API_URL}/registrations`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'idempotency-key': key, 'x-region': REGION },
      body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
  } catch {
    return { kind: 'unreachable' };
  }

  const json = await readJson(response);
  if (response.ok) {
    const created = registrationResponseSchema.safeParse(json);
    return created.success ? { kind: 'created', response: created.data } : { kind: 'unreadable' };
  }
  const error = apiErrorSchema.safeParse(json);
  return error.success ? { kind: 'rejected', error: error.data } : { kind: 'unreadable' };
};
