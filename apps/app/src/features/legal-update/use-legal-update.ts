import { type LegalAcceptances, legalAcceptancesSchema } from '@katinails/contracts';
import type { LegalDocument } from '@katinails/domain';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { CommandKeys } from '../../lib/command-keys.ts';
import { signInAgain } from '../../lib/expired-session.ts';
import { sendForAccount } from '../../lib/session-command.ts';
import { tabAccount } from '../../lib/tab-account.ts';
import { pendingDocumentsQuery } from './pending-documents.ts';
import { type Notice, replyOf } from './reply.ts';

/** Documentos pendientes, casillas marcadas y envío de la aceptación. */
export function useLegalUpdate() {
  const queryClient = useQueryClient();
  const { data: documents, isError, isFetching, refetch } = useQuery(pendingDocumentsQuery);
  const [keys] = useState(() => new CommandKeys());
  const router = useRouter();
  const [pathname] = useState(() => router.latestLocation.pathname);
  const isMounted = useRef(false);
  const isBusy = useRef(false);
  const [isSending, setIsSending] = useState(false);
  const [checked, setChecked] = useState<readonly LegalDocument[]>([]);
  const [notice, setNotice] = useState<Notice>();

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  /** Falso desde que sale, aunque la pantalla siguiente todavía esté cargando. */
  const isOpen = () => isMounted.current && router.latestLocation.pathname === pathname;

  async function deliver(body: string) {
    const command = {
      path: '/legal-acceptances',
      body,
      key: keys.keyFor(body),
      schema: legalAcceptancesSchema,
    };
    const outcome = await sendForAccount(command, tabAccount());
    keys.settle(outcome);
    return replyOf(outcome);
  }

  /**
   * Envía, y pide entrar las veces que haga falta. `undefined` si la persona salió: puede haber otra
   * cuenta, y la respuesta ya no es para lo que se ve.
   */
  async function deliverWhileOpen(body: string) {
    while (isOpen()) {
      const reply = await deliver(body);
      if (!isOpen()) return undefined;
      if (reply.kind !== 'signed_out') return reply;
      // Cerró el diálogo sin entrar: ya va a "/login".
      if (!(await signInAgain())) return undefined;
    }
    return undefined;
  }

  /** Acepta en un solo envío todos los documentos que se ven. */
  async function accept() {
    // Sin conexión no se intenta: las casillas siguen marcadas.
    if (isBusy.current || !navigator.onLine || !documents) return;
    isBusy.current = true;
    setIsSending(true);
    setNotice(undefined);
    const body = JSON.stringify({
      documents: documents.map(({ document, version }) => ({ document, version })),
    } satisfies LegalAcceptances);

    const reply = await deliverWhileOpen(body);
    if (reply?.kind === 'done') {
      // Sin nada pendiente la pantalla sale sola.
      queryClient.setQueryData(pendingDocumentsQuery.queryKey, []);
      return;
    }
    if (reply?.kind === 'outdated') {
      await refetch();
      // Después de leer: lo que se marcó con el texto anterior a la vista no vale para el nuevo.
      setChecked([]);
    }
    isBusy.current = false;
    setIsSending(false);
    setNotice(reply);
  }

  /** Lee otra vez. Si la sesión terminó, primero pide entrar. */
  async function retry() {
    if (await signInAgain()) await refetch();
  }

  return {
    /** `undefined` mientras se leen. */
    documents,
    hasFailed: isError,
    isReading: isFetching,
    retry: () => void retry(),
    isChecked: (document: LegalDocument) => checked.includes(document),
    toggle: (document: LegalDocument) => {
      setChecked((old) =>
        old.includes(document) ? old.filter((item) => item !== document) : [...old, document],
      );
    },
    accept: () => void accept(),
    isSending,
    notice,
  };
}

export type LegalUpdate = ReturnType<typeof useLegalUpdate>;
