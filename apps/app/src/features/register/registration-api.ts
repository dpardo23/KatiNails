import {
  type ApiError,
  apiErrorSchema,
  type RegistrationResponse,
  registrationResponseSchema,
} from '@katinails/contracts';

const REGION = 'sa-east-1';
const TIMEOUT_MS = 30_000;

export type SendOutcome =
  /** `requestId` identifica la solicitud en los registros de la API. */
  | { kind: 'created'; response: RegistrationResponse; requestId: string | null }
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
    if (!created.success) return { kind: 'unreadable' };
    const requestId = response.headers.get('x-request-id');
    return { kind: 'created', response: created.data, requestId };
  }
  const error = apiErrorSchema.safeParse(json);
  return error.success ? { kind: 'rejected', error: error.data } : { kind: 'unreadable' };
};
