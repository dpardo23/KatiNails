import type { Role } from '@katinails/domain';
import type { RequestIdVariables } from '../request-id.ts';
import type { RequestTrace } from '../request-trace.ts';

/** Variables que cada solicitud lleva en su contexto. */
export interface ApiEnv {
  Variables: RequestIdVariables & {
    trace: RequestTrace;
    /** Persona de la sesión verificada. Falta en las rutas públicas. */
    session?: { userId: string; role: Role };
  };
}
