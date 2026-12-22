/** Causa de una falla, sin mensajes: los de Postgres pueden traer valores de la fila. */
export interface Failure {
  stage: string;
  name: string;
  code?: string;
  table?: string;
  constraint?: string;
}

// Solo identificadores cortos: un texto libre no pasa.
const IDENTIFIER = /^[\w:.-]{1,80}$/;

function describeFailure(stage: string, error: unknown): Failure {
  const source = (typeof error === 'object' ? error : null) as Record<string, unknown> | null;
  const identifier = (key: string, field: string) => {
    const value = source?.[key];
    return typeof value === 'string' && IDENTIFIER.test(value) ? { [field]: value } : {};
  };
  return {
    stage,
    name: 'UnknownError',
    ...identifier('name', 'name'),
    ...identifier('code', 'code'),
    ...identifier('table_name', 'table'),
    ...identifier('constraint_name', 'constraint'),
  };
}

/** Lo que se sabe de una solicitud, para su línea de registro. */
export class RequestTrace {
  readonly requestId: string;
  command = 'unknown';
  code = 'ok';
  externalMs = 0;
  readonly failures: Failure[] = [];

  constructor(requestId: string) {
    this.requestId = requestId;
  }

  /** Mide el tiempo en un servicio externo. */
  async external<T>(work: () => Promise<T>): Promise<T> {
    const start = performance.now();
    try {
      return await work();
    } finally {
      this.externalMs += performance.now() - start;
    }
  }

  fail(stage: string, error: unknown): void {
    this.failures.push(describeFailure(stage, error));
  }
}
