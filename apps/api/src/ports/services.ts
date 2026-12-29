import type { Session } from '@katinails/contracts';
import type { Failure } from '../request-trace.ts';

export interface NewUser {
  id: string;
  email: string;
  password: string;
  keyMark: string;
}

interface Credentials {
  email: string;
  password: string;
}

/** Un token de Google y su *nonce* en claro. */
interface GoogleCredentials {
  idToken: string;
  nonce: string;
}

export interface AuthGateway {
  /**
   * Un correo que ya existe es un `ApiError` con `email_taken`. `keyMark` queda en la usuaria: dice
   * qué solicitud la creó.
   */
  createUser(user: NewUser): Promise<void>;
  /** Si la usuaria no existe, no hace nada. */
  deleteUser(id: string): Promise<void>;
  /** Cambia la contraseña y cierra todas las sesiones de la cuenta. */
  changePassword(id: string, password: string): Promise<void>;
  /** De una cuenta recién creada: cualquier rechazo es una falla. */
  signIn(credentials: Credentials): Promise<Session>;
  /** Una contraseña o un correo incorrectos son un `ApiError` con `invalid_credentials`. */
  openSession(credentials: Credentials): Promise<{ accountId: string; session: Session }>;
  /**
   * Si nadie tiene esa cuenta de Google ni su correo, crea la usuaria. `undefined` si la base no le
   * dio permiso: Auth deshace todo. El token ya se verificó: cualquier otro rechazo es una falla.
   */
  openGoogleSession(
    credentials: GoogleCredentials,
  ): Promise<{ accountId: string; session: Session } | undefined>;
}

/** Datos de un token de Google verificado. */
export interface GoogleIdentity {
  /** Id de la persona en Google: no cambia nunca. */
  sub: string;
  email: string;
  emailVerified: boolean;
}

export interface GoogleTokenVerifier {
  /** `undefined` si el token no vale. Si no se puede comprobar, falla. */
  verify(idToken: string, nonce: string): Promise<GoogleIdentity | undefined>;
}

/** Datos de una sesión verificada. El rol y el nivel son los del token, sin interpretar. */
interface SessionClaims {
  /** `sub`: siempre un UUID. */
  userId: string;
  userRole: unknown;
  aal: unknown;
}

export interface SessionVerifier {
  /**
   * `undefined` si el token no vale. Vencido, pero válido en todo lo demás, es un `ApiError` con
   * `session_expired`. Si no se puede comprobar, falla.
   */
  verify(token: string): Promise<SessionClaims | undefined>;
}

export interface CaptchaVerifier {
  /**
   * `false` si la ficha no vale. Si no se puede comprobar, falla. Una ficha sirve una sola vez,
   * salvo que se repita con la misma llave de idempotencia.
   */
  verify(token: string, idempotencyKey: string): Promise<boolean>;
}

/** Línea de registro de una solicitud, sin datos personales. */
export interface RequestLog {
  request_id: string;
  command: string;
  status: number;
  code: string;
  duration_ms: number;
  external_ms: number;
  failures?: Failure[];
}

export interface ErrorReporter {
  /** Nunca falla: si no se puede enviar, el error queda en el registro. */
  report(log: RequestLog): Promise<void>;
}
