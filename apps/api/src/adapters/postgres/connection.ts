import postgres from 'postgres';

export interface ConnectionOptions {
  databaseUrl: string;
  isLocal: boolean;
}

/** Un solo cliente por instancia. */
export function connect({ databaseUrl, isLocal }: ConnectionOptions) {
  return postgres(databaseUrl, {
    max: 1,
    // El pooler reparte cada transacción: nada puede quedar en la conexión.
    prepare: false,
    fetch_types: false,
    ssl: isLocal ? false : 'require',
    connect_timeout: 10,
    idle_timeout: 60,
    // Los avisos de Postgres no van al registro.
    onnotice: () => undefined,
  });
}
