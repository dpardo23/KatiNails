import { accountLocaleSchema } from '@katinails/contracts';
import type { Locale } from '@katinails/domain';
import { type CommandOutcome, isFinalRejection, sendCommand } from '../lib/api.ts';
import { accountOf } from '../lib/session-role.ts';
import { readAccessToken } from '../lib/session.ts';
import type { SaveProblem, SaveResult } from './locale-preference.ts';

// Este módulo trae supabase-js y los esquemas: se importa con `import()` cuando hace falta.

function problemOf(outcome: CommandOutcome<unknown>): SaveProblem {
  if (outcome.kind !== 'rejected') return { kind: 'failed' };
  const { error, request_id: requestId, retryAfter } = outcome.error;
  return error === 'rate_limited'
    ? { kind: 'rate_limited', seconds: retryAfter }
    : { kind: 'failed', requestId };
}

/** Guarda el idioma en la cuenta, si la sesión sigue siendo de ella. */
export async function saveLocale(
  accountId: string,
  locale: Locale,
  key: string,
): Promise<SaveResult> {
  let accessToken: string | undefined;
  try {
    accessToken = await readAccessToken();
  } catch {
    return { kind: 'unsaved', isFinal: false, problem: { kind: 'failed' } };
  }
  if (accessToken === undefined || accountOf(accessToken) !== accountId) {
    return { kind: 'signed_out' };
  }
  const outcome = await sendCommand({
    method: 'PUT',
    path: '/account/locale',
    body: JSON.stringify({ locale }),
    key,
    accessToken,
    schema: accountLocaleSchema,
  });
  if (outcome.kind === 'done') return { kind: 'saved' };
  if (outcome.kind === 'rejected' && outcome.error.error === 'unauthorized') {
    return { kind: 'signed_out' };
  }
  return { kind: 'unsaved', isFinal: isFinalRejection(outcome), problem: problemOf(outcome) };
}
