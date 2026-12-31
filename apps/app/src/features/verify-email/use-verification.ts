import { VERIFICATION_CODE_LIFETIME_MINUTES } from '@katinails/domain';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useEffect, useRef, useState } from 'react';
import { accountNoticeQuery, setAccountNotice } from '../../lib/account-notice.ts';
import { discardDraft, readDraft, saveDraft } from '../../lib/draft.ts';
import { signInAgain } from '../../lib/expired-session.ts';
import { startResendWait } from '../../lib/resend-wait.ts';
import { tabAccount } from '../../lib/tab-account.ts';
import { isComplete, toCode } from '../../lib/code.ts';
import { CommandKeys } from '../../lib/command-keys.ts';
import { type Problem, type Reply, replyOf } from './reply.ts';
import { sendVerification, type VerificationCommand } from './verification-api.ts';

/** Nombre del código en lo guardado cuando vence la sesión. */
const DRAFT = 'email-code';

export interface CommandProblem {
  /** Distinto en cada envío: el mismo error dos veces son dos avisos. */
  id: string;
  command: VerificationCommand;
  problem: Problem;
}

/**
 * Verificación del correo: lo escrito, los envíos y su resultado. `onSignedOut` avisa que la sesión
 * venció y la persona no quiso entrar de nuevo.
 */
export function useVerification(onSignedOut?: () => void) {
  const queryClient = useQueryClient();
  const { data: notice } = useQuery(accountNoticeQuery);
  const email = notice?.kind === 'unverified_email' ? notice.email : undefined;
  const [keys] = useState(() => new CommandKeys());
  const isBusy = useRef(false);
  const [sending, setSending] = useState<VerificationCommand>();
  // Lo que la misma cuenta había escrito antes de que venciera su sesión.
  const [code, setCode] = useState(() => readDraft(DRAFT, tabAccount()) ?? '');
  const [failure, setFailure] = useState<CommandProblem>();
  const [isVerified, setIsVerified] = useState(false);
  const [isSignedOut, setIsSignedOut] = useState(false);

  // Lo recuperado ya está en la pantalla: en el teléfono no hace falta.
  useEffect(() => {
    if (readDraft(DRAFT, tabAccount()) !== undefined) discardDraft(DRAFT);
  }, []);

  async function apply(
    command: VerificationCommand,
    reply: Exclude<Reply, { kind: 'signed_out' }>,
  ) {
    if (command === 'resend' && reply.kind === 'done') {
      startResendWait();
      setCode('');
      return;
    }
    switch (reply.kind) {
      case 'done':
      case 'already_verified':
        // Antes que el aviso: sin él, la pantalla creería que ya no hay nada que hacer aquí.
        setIsVerified(true);
        await setAccountNotice(queryClient, null);
        return;
      case 'too_soon':
        startResendWait(reply.seconds);
        return;
      case 'code_invalid':
      case 'code_unusable':
        setCode('');
    }
    setFailure({ id: crypto.randomUUID(), command, problem: reply });
  }

  /** `undefined` si mientras tanto la pestaña cambió de cuenta: esa respuesta ya no es de nadie. */
  async function deliver(
    command: VerificationCommand,
    value: string,
    accountId: string | undefined,
  ): Promise<Reply | undefined> {
    const body = JSON.stringify(command === 'verify' ? { code: value } : {});
    setSending(command);
    // Pedir otro código siempre estrena llave: repetirla tras un corte daría por enviado un correo
    // que no sale. La API ya frena los pedidos seguidos con `resend_too_soon`.
    const key = command === 'verify' ? keys.keyFor(body) : crypto.randomUUID();
    const outcome = await sendVerification(command, body, key, accountId);
    if (command === 'verify') keys.settle(outcome);
    setSending(undefined);
    return tabAccount() === accountId ? replyOf(outcome) : undefined;
  }

  /** Pide entrar de nuevo. Con `true` entró la misma cuenta y se puede enviar otra vez. */
  async function recover(value: string): Promise<boolean> {
    setIsSignedOut(true);
    if (value !== '') saveDraft(DRAFT, value, tabAccount(), VERIFICATION_CODE_LIFETIME_MINUTES);
    if (!(await signInAgain(email))) return false;
    discardDraft(DRAFT);
    setIsSignedOut(false);
    return true;
  }

  /** `value`: lo escrito. También al pedir otro código: si la sesión venció, se guarda. */
  async function send(command: VerificationCommand, value: string) {
    // Sin conexión no se intenta: lo escrito se queda y "Verificar" lo envía al volver.
    if (isBusy.current || !navigator.onLine) return;
    isBusy.current = true;
    setFailure(undefined);
    const accountId = tabAccount();
    let reply = await deliver(command, value, accountId);
    while (reply?.kind === 'signed_out') {
      if (!(await recover(value))) {
        onSignedOut?.();
        return;
      }
      reply = await deliver(command, value, accountId);
    }
    isBusy.current = false;
    if (reply) await apply(command, reply);
  }

  /** Guarda lo escrito. Al completar el último dígito, se envía solo. */
  function write(text: string) {
    const next = toCode(text);
    if (isBusy.current || next === code) return;
    setCode(next);
    setFailure(undefined);
    if (isComplete(next)) void send('verify', next);
  }

  return {
    /** Vacío mientras no se sabe a qué correo se envió. */
    email,
    code,
    write,
    verify: () => void send('verify', code),
    resend: () => void send('resend', code),
    sending,
    failure,
    isVerified,
    /** La sesión venció: se pidió entrar de nuevo, o ya va a "/login". */
    isSignedOut,
  };
}

export type Verification = ReturnType<typeof useVerification>;
