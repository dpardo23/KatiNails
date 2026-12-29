import { ApiError, errorBody } from '../errors.ts';
import type {
  IdempotencyRepository,
  KeyClaim,
  Repositories,
  UnitOfWork,
  UsageLimit,
} from '../ports/repositories.ts';
import type { RequestTrace } from '../request-trace.ts';
import type { Secrets } from '../secrets.ts';
import { consumeOrReject } from './usage-limits.ts';

const CLAIM_ATTEMPTS = 3;

export interface CommandRequest {
  command: string;
  key: string;
  /** Cuerpo tal como llegó. */
  body: string;
  /**
   * Se cuentan antes de tomar la llave, siempre en el mismo orden. Una llave repetida que ya tiene
   * respuesta, o que sigue en curso, responde antes y no cuenta.
   */
  limits: readonly { bucket: string; limit: UsageLimit }[];
}

export interface CommandResponse {
  status: number;
  /** JSON ya escrito: un reintento recibe el mismo texto. */
  body: string;
}

/** Un rechazo definitivo, como respuesta que se guarda. */
export const rejection = (error: ApiError, requestId: string): CommandResponse => ({
  status: error.status,
  body: JSON.stringify(errorBody(error, requestId)),
});

export interface Claimed extends KeyClaim {
  /** Lo que un intento anterior con esta llave ya creó. */
  resourceId: string | null;
}

interface Dependencies {
  unitOfWork: UnitOfWork;
  secrets: Secrets;
}

type ClaimResult = { claimed: Claimed } | { stored: CommandResponse } | 'lost_race';

async function claimKey(
  { unitOfWork, secrets }: Dependencies,
  { command, key, body, limits }: CommandRequest,
): Promise<Exclude<ClaimResult, 'lost_race'>> {
  const requestHash = await secrets.fingerprint(command, body);

  const attempt = async (repositories: Repositories): Promise<ClaimResult> => {
    const { idempotency } = repositories;
    const stored = await idempotency.find(key);
    if (stored) {
      if (stored.requestHash !== requestHash) throw new ApiError('idempotency_key_reused');
      // La respuesta puede llevar una sesión: vieja no se entrega, el comando arma otra.
      const isFinal = !stored.isStale || stored.resourceId === null;
      if (stored.status === 'done' && stored.response && isFinal) {
        return { stored: stored.response };
      }
      if (stored.status === 'in_progress' && !stored.isStale) {
        throw new ApiError('request_in_progress');
      }
    }
    for (const { bucket, limit } of limits) await consumeOrReject(repositories, bucket, limit);
    const claim = stored
      ? await idempotency.retake(key)
      : await idempotency.insert(command, key, requestHash);
    // Otra solicitud ganó: se deshace el intento contado y se vuelve a mirar la llave.
    if (!claim) throw new LostRaceError();
    return { claimed: { ...claim, resourceId: stored?.resourceId ?? null } };
  };

  for (let count = 1; count <= CLAIM_ATTEMPTS; count += 1) {
    const result = await unitOfWork.run(attempt).catch((error: unknown) => {
      if (error instanceof LostRaceError) return 'lost_race' as const;
      throw error;
    });
    if (result !== 'lost_race') return result;
  }
  throw new ApiError('request_in_progress');
}

class LostRaceError extends Error {}

/**
 * Guarda la respuesta y cierra la llave, en la transacción de quien la llama. Si el turno ya no vale,
 * falla y esa transacción se deshace entera.
 */
export type Finish = (
  idempotency: IdempotencyRepository,
  response: CommandResponse,
) => Promise<CommandResponse>;

/** Otra solicitud retomó la llave. */
export class LostClaimError extends Error {
  override readonly name = 'LostClaimError';
}

/**
 * Corre un comando una sola vez por llave. Un reintento del que ya terminó recibe la respuesta
 * guardada. Si el comando creó algo, solo durante 5 minutos: después, `work` vuelve a correr con lo
 * que ya creó. Si falla, la llave queda libre para volver a intentarlo. `work` termina siempre con
 * `finish`: en la transacción de su efecto (ADR-0039), o aparte si antes llama a otro servicio.
 */
export async function runOnce(
  dependencies: Dependencies,
  request: CommandRequest,
  trace: RequestTrace,
  work: (claimed: Claimed, finish: Finish) => Promise<CommandResponse>,
): Promise<CommandResponse> {
  const { unitOfWork, secrets } = dependencies;
  const context = `${request.command}:${request.key}`;
  const result = await claimKey(dependencies, request);
  if ('stored' in result) {
    const { status, body } = result.stored;
    return { status, body: await secrets.open(body, context) };
  }

  const { claimed } = result;
  const finish: Finish = async (idempotency, response) => {
    const body = await secrets.seal(response.body, context);
    if (!(await idempotency.complete(claimed, { ...response, body }))) throw new LostClaimError();
    return response;
  };
  try {
    return await work(claimed, finish);
  } catch (error) {
    // Solo cambia una llave en curso: si ya quedó terminada, no se pisa.
    await unitOfWork
      .run(({ idempotency }) => idempotency.release(claimed))
      .catch((failure: unknown) => {
        trace.fail('release_key', failure);
      });
    throw error;
  }
}
