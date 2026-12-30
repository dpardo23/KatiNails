// Resumen de ejemplo en portugués. cspell:ignore Primeira mudança Postg
import { randomUUID } from 'node:crypto';
import { expect } from 'vitest';
import { localStatus } from './auth.ts';
import {
  type LegalVersion,
  publishLegalVersion,
  readAccount,
  resetLegalVersions,
} from './database.ts';
import { expectError, postCommand, type register, uniqueIp } from './registration.ts';

type Account = Awaited<ReturnType<typeof register>>;
type Reply = Awaited<ReturnType<typeof postCommand>>;
type AcceptedDocument = Pick<LegalVersion, 'document' | 'version'>;

/** Una versión nueva, vigente desde ahora, con su resumen de cambios. */
export function newVersion(document: LegalVersion['document'], version: string): LegalVersion {
  return {
    document,
    version,
    effective_at: new Date().toISOString(),
    summary: {
      es: [`Primer cambio de ${version}.`, `Segundo cambio de ${version}.`],
      en: [`First change in ${version}.`, `Second change in ${version}.`],
      pt: [`Primeira mudança de ${version}.`, `Segunda mudança de ${version}.`],
    },
  };
}

/**
 * Mientras corre `action`, están publicadas "3.0.0" y las versiones indicadas. `action` puede publicar
 * otras. Al terminar, pase lo que pase, queda solo "3.0.0".
 */
export async function whilePublished<T>(
  versions: LegalVersion[],
  action: () => Promise<T>,
): Promise<T> {
  // También al empezar: una corrida anterior pudo cortarse.
  await resetLegalVersions();
  try {
    for (const legalVersion of versions) await publishLegalVersion(legalVersion);
    return await action();
  } finally {
    await resetLegalVersions();
  }
}

/** Envía la aceptación de esos documentos. `extra`: campos de más en el cuerpo. */
export function acceptLegal(
  account: Account,
  documents: AcceptedDocument[],
  { key = randomUUID(), extra = {} }: { key?: string; extra?: object } = {},
): Promise<Reply> {
  const ip = uniqueIp();
  return postCommand(
    '/legal-acceptances',
    { documents, ...extra },
    {
      'Idempotency-Key': key,
      'X-Forwarded-For': ip,
      'CF-Connecting-IP': ip,
      Authorization: `Bearer ${account.session.access_token}`,
    },
  );
}

/** La respuesta trae solo los documentos enviados. */
export function expectAccepted(reply: Reply, documents: AcceptedDocument[]): void {
  expect(reply.status, reply.text).toBe(200);
  expect(reply.body).toStrictEqual({ documents });
}

export function expectOutdated(reply: Reply): void {
  expectError(reply, 409, 'legal_version_outdated');
}

/** Documentos pendientes, leídos como la app: con la llave publicable y la sesión de la clienta. */
export async function readPending(account: Account): Promise<LegalVersion[]> {
  const { API_URL, PUBLISHABLE_KEY } = await localStatus();
  const res = await fetch(`${API_URL}/rest/v1/my_pending_legal_documents`, {
    headers: {
      apikey: PUBLISHABLE_KEY,
      Authorization: `Bearer ${account.session.access_token}`,
    },
  });
  const text = await res.text();
  expect(res.status, text).toBe(200);
  const rows = JSON.parse(text) as LegalVersion[];
  // PostgREST escribe la zona como "+00:00": se compara el instante, no el texto.
  return rows.map((row) => ({ ...row, effective_at: new Date(row.effective_at).toISOString() }));
}

/** Las aceptaciones guardadas de la cuenta, en orden: documento y, en cada uno, de la primera a la última. */
export async function expectHistory({ accountId }: Account, history: string[]): Promise<void> {
  const { acceptances } = await readAccount(accountId);
  expect(acceptances.map(({ document, version }) => `${document} ${version}`)).toEqual(history);
}

/** El p95 de esos tiempos, en ms. */
export function p95(durations: number[]): number {
  const sorted = durations.toSorted((a, b) => a - b);
  return sorted[Math.ceil(sorted.length * 0.95) - 1] ?? Number.NaN;
}
