import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { accountNoticeQuery, setAccountNotice } from '../../lib/account-notice.ts';
import { startResendWait } from '../../lib/resend-wait.ts';
import { isComplete, toCode } from './code.ts';
import { CommandKeys } from './command-keys.ts';
import { type Problem, replyOf } from './reply.ts';
import { sendVerification, type VerificationCommand } from './verification-api.ts';

export interface CommandProblem {
  /** Distinto en cada envío: el mismo error dos veces son dos avisos. */
  id: string;
  command: VerificationCommand;
  problem: Problem;
}

/** Verificación del correo: lo escrito, los envíos y su resultado. */
export function useVerification() {
  const queryClient = useQueryClient();
  const { data: notice } = useQuery(accountNoticeQuery);
  const [keys] = useState(() => new CommandKeys());
  const isBusy = useRef(false);
  const [sending, setSending] = useState<VerificationCommand>();
  const [code, setCode] = useState('');
  const [failure, setFailure] = useState<CommandProblem>();
  const [isVerified, setIsVerified] = useState(false);

  async function apply(command: VerificationCommand, reply: ReturnType<typeof replyOf>) {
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
      case 'signed_out': {
        // Si quedara guardada, "/login" devolvería a la persona sin dejarla entrar.
        const { forgetSession } = await import('../../lib/session.ts');
        forgetSession();
        break;
      }
      case 'code_invalid':
      case 'code_unusable':
        setCode('');
    }
    setFailure({ id: crypto.randomUUID(), command, problem: reply });
  }

  async function send(command: VerificationCommand, body: string) {
    // Sin conexión no se intenta: lo escrito se queda y "Verificar" lo envía al volver.
    if (isBusy.current || !navigator.onLine) return;
    isBusy.current = true;
    setSending(command);
    setFailure(undefined);
    // Pedir otro código siempre estrena llave: repetirla tras un corte daría por enviado un correo
    // que no sale. La API ya frena los pedidos seguidos con `resend_too_soon`.
    const key = command === 'verify' ? keys.keyFor(body) : crypto.randomUUID();
    const outcome = await sendVerification(command, body, key);
    if (command === 'verify') keys.settle(outcome);
    isBusy.current = false;
    setSending(undefined);
    await apply(command, replyOf(outcome));
  }

  const verify = (value: string) => void send('verify', JSON.stringify({ code: value }));

  /** Guarda lo escrito. Al completar el último dígito, se envía solo. */
  function write(text: string) {
    const next = toCode(text);
    if (isBusy.current || next === code) return;
    setCode(next);
    setFailure(undefined);
    if (isComplete(next)) verify(next);
  }

  return {
    /** Vacío mientras no se sabe a qué correo se envió. */
    email: notice?.kind === 'unverified_email' ? notice.email : undefined,
    code,
    write,
    verify: () => {
      verify(code);
    },
    resend: () => void send('resend', '{}'),
    sending,
    failure,
    isVerified,
  };
}

export type Verification = ReturnType<typeof useVerification>;
