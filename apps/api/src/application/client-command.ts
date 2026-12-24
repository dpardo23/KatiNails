import { ApiError, errorBody } from '../errors.ts';
import type { Repositories, UnitOfWork } from '../ports/repositories.ts';
import type { RequestTrace } from '../request-trace.ts';
import type { Secrets } from '../secrets.ts';
import { type CommandResponse, runOnce } from './idempotency.ts';
import { SESSION_LIMITS } from './usage-limits.ts';

/** Los límites de una sesión se comparten entre todos los comandos. */
const SESSION_SCOPE = 'session';

export interface ClientRequest {
  /** Id de la usuaria de la sesión verificada. */
  accountId: string;
  key: string;
  body: string;
  ip: string;
}

/** Cada transacción escribe a nombre de la clienta desde su primera consulta. */
function actingAs(unitOfWork: UnitOfWork, accountId: string): UnitOfWork {
  return {
    run: (work) =>
      unitOfWork.run(async (repositories) => {
        await repositories.actAsClient(accountId);
        return work(repositories);
      }),
  };
}

/**
 * Corre el comando de una clienta una sola vez por llave. Su efecto y el cierre de la llave van en una
 * misma transacción. Un rechazo definitivo se devuelve: lo que `work` guardó se conserva y un reintento recibe la misma respuesta. Uno
 * pasajero se lanza: no se guarda nada y la llave queda libre.
 */
export async function runClientCommand(
  dependencies: { unitOfWork: UnitOfWork; secrets: Secrets },
  command: string,
  { accountId, key, body, ip }: ClientRequest,
  trace: RequestTrace,
  work: (repositories: Repositories) => Promise<CommandResponse | ApiError>,
): Promise<CommandResponse> {
  const { secrets } = dependencies;
  const unitOfWork = actingAs(dependencies.unitOfWork, accountId);
  const limits = [
    {
      bucket: await secrets.bucket(SESSION_SCOPE, 'user', accountId),
      limit: SESSION_LIMITS.user,
    },
    { bucket: await secrets.bucket(SESSION_SCOPE, 'ip', ip), limit: SESSION_LIMITS.ip },
  ];
  return runOnce(
    { unitOfWork, secrets },
    { command, key, body, limits },
    trace,
    (_claimed, finish) =>
      unitOfWork.run(async (repositories) => {
        const result = await work(repositories);
        const response =
          result instanceof ApiError
            ? { status: result.status, body: JSON.stringify(errorBody(result, trace.requestId)) }
            : result;
        return finish(repositories.idempotency, response);
      }),
  );
}
