const KEY = 'katinails.draft';

interface Draft {
  /** Formulario del que salió. */
  name: string;
  value: string;
  accountId: string;
  expiresAt: number;
}

function read(): Draft | undefined {
  try {
    const draft = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Draft | null;
    return draft ?? undefined;
  } catch {
    return undefined;
  }
}

const isExpired = ({ expiresAt }: Draft) => expiresAt <= Date.now();

/** Borra lo guardado, o solo lo de ese formulario. */
export function discardDraft(name?: string): void {
  if (name !== undefined && read()?.name !== name) return;
  try {
    localStorage.removeItem(KEY);
  } catch {
    // Con el almacenamiento bloqueado no hay nada guardado.
  }
}

export function discardExpiredDraft(): void {
  const draft = read();
  if (draft && isExpired(draft)) discardDraft();
}

/** Al entrar una cuenta: lo que escribió otra persona no le sirve. */
export function discardDraftOfOthers(accountId: string | undefined): void {
  if (read()?.accountId !== accountId) discardDraft();
}

/** Guarda en el teléfono lo escrito cuando la sesión venció. Hay uno solo: el último. */
export function saveDraft(
  name: string,
  value: string,
  accountId: string | undefined,
  lifetimeMinutes: number,
): void {
  if (accountId === undefined) return;
  const lifetime = lifetimeMinutes * 60_000;
  try {
    const draft: Draft = { name, value, accountId, expiresAt: Date.now() + lifetime };
    localStorage.setItem(KEY, JSON.stringify(draft));
    setTimeout(discardExpiredDraft, lifetime);
  } catch {
    // Sin lugar para guardarlo, sigue en la pantalla.
  }
}

/** Lo que esa cuenta dejó escrito en ese formulario, si todavía sirve. */
export function readDraft(name: string, accountId: string | undefined): string | undefined {
  const draft = read();
  if (!draft || isExpired(draft)) return undefined;
  return draft.name === name && draft.accountId === accountId ? draft.value : undefined;
}
