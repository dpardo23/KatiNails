import { type RefObject, useEffect, useRef, useState } from 'react';
import { TokenQueue } from './token-queue.ts';
import { loadTurnstile, type Turnstile } from './turnstile-script.ts';

const TOKEN_TIMEOUT_MS = 15_000;

type TurnstileStatus = 'loading' | 'ready' | 'interactive' | 'failed';

export interface TurnstileControl {
  containerRef: RefObject<HTMLDivElement | null>;
  status: TurnstileStatus;
  /** Toma la ficha, que sirve una sola vez, y deja el widget preparando la siguiente. */
  takeToken: () => Promise<string | null>;
  retry: () => void;
}

/**
 * Widget de Turnstile en `containerRef`. Cambiar de idioma lo dibuja de nuevo. `action` es el nombre
 * de la pantalla en el panel de Cloudflare.
 */
export function useTurnstile(language: string, action: string): TurnstileControl {
  const containerRef = useRef<HTMLDivElement>(null);
  const resetRef = useRef<() => void>(undefined);
  const [tokens] = useState(() => new TokenQueue());
  const [status, setStatus] = useState<TurnstileStatus>('loading');
  const [round, setRound] = useState(0);

  useEffect(() => {
    let isActive = true;
    let remove: (() => void) | undefined;
    const fail = () => {
      if (!isActive) return;
      tokens.fail();
      setStatus('failed');
    };
    const draw = (turnstile: Turnstile) => {
      if (!isActive || !containerRef.current) return;
      const widgetId = turnstile.render(containerRef.current, {
        sitekey: import.meta.env.VITE_TURNSTILE_SITE_KEY,
        action,
        language,
        size: 'flexible',
        appearance: 'interaction-only',
        'response-field': false,
        callback: (token) => {
          tokens.offer(token);
          setStatus('ready');
        },
        'expired-callback': () => {
          tokens.discard();
          setStatus('loading');
        },
        'error-callback': () => {
          fail();
          return true;
        },
        'unsupported-callback': fail,
        'before-interactive-callback': () => {
          setStatus('interactive');
        },
        'after-interactive-callback': () => {
          setStatus('loading');
        },
      });
      resetRef.current = () => {
        setStatus('loading');
        turnstile.reset(widgetId);
      };
      remove = () => {
        turnstile.remove(widgetId);
      };
    };
    loadTurnstile().then(draw).catch(fail);

    return () => {
      isActive = false;
      resetRef.current = undefined;
      tokens.discard();
      remove?.();
    };
  }, [language, action, round, tokens]);

  return {
    containerRef,
    status,
    takeToken: async () => {
      if (status === 'failed') return null;
      const token = await tokens.take(TOKEN_TIMEOUT_MS);
      if (token !== null) resetRef.current?.();
      return token;
    },
    retry: () => {
      setStatus('loading');
      setRound((count) => count + 1);
    },
  };
}
