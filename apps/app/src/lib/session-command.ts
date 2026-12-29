import { type Command, type CommandOutcome, sendCommand } from './api.ts';
import { accountOf } from './session-role.ts';

interface Sent<T> {
  outcome: CommandOutcome<T>;
  /** El último token que recibió la API. */
  accessToken: string;
}

/**
 * Envía un comando con la sesión. Si la API responde que venció, la renueva y repite una sola vez,
 * con la misma llave: pasa cuando el reloj del teléfono está atrasado y el token parece vigente.
 */
export async function sendWithSession<T>(
  command: Command<T>,
  accessToken: string,
): Promise<Sent<T>> {
  const outcome = await sendCommand({ ...command, accessToken });
  if (outcome.kind !== 'rejected' || outcome.error.error !== 'session_expired') {
    return { outcome, accessToken };
  }
  let renewed: string | undefined;
  try {
    const { renewAccessToken } = await import('./session.ts');
    renewed = await renewAccessToken();
  } catch {
    return { outcome: { kind: 'unreachable' }, accessToken };
  }
  // Rechazada, o mientras tanto entró otra cuenta: esto no se envía a su nombre.
  if (renewed === undefined || accountOf(renewed) !== accountOf(accessToken)) {
    return { outcome, accessToken };
  }
  return {
    outcome: await sendCommand({ ...command, accessToken: renewed }),
    accessToken: renewed,
  };
}
