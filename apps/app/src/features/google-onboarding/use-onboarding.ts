import { googleRegistrationResponseSchema } from '@katinails/contracts';
import { useQueryClient } from '@tanstack/react-query';
import { useBlocker, useRouter } from '@tanstack/react-router';
import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { currentLocale, localePreference } from '../../i18n/index.ts';
import { setAccountNotice } from '../../lib/account-notice.ts';
import { signedInRoute } from '../../lib/home-route.ts';
import { logOut } from '../../lib/logout.ts';
import { finishOnboarding, pendingOnboarding } from '../../lib/onboarding.ts';
import { sendForAccount } from '../../lib/session-command.ts';
import { Submission } from '../../lib/submission.ts';
import { restartTab, tabAccount } from '../../lib/tab-account.ts';
import { toFieldError } from '../register/resolver.ts';
import {
  createResolver,
  type FieldName,
  firstOf,
  initialForm,
  type KnownAnswers,
  type OnboardingFormValues,
  phoneOf,
  toGoogleRegistration,
  valueOf,
} from './form.ts';
import { type Notice, replyOf } from './reply.ts';

function createTools(accountId: string) {
  const known: KnownAnswers = {};
  return {
    /** Guarda lo que la API ya respondió, para seguir marcándolo. */
    remember: (answers: KnownAnswers) => Object.assign(known, answers),
    resolver: createResolver(known),
    /** Siempre a nombre de la cuenta del formulario, aunque en la pestaña haya entrado otra. */
    submission: new Submission((body, key) =>
      sendForAccount(
        { path: '/google-registrations', body, key, schema: googleRegistrationResponseSchema },
        accountId,
      ),
    ),
  };
}

/** Hasta terminar no se va a otra pantalla: lo escrito y la página de origen siguen aquí. */
const isPending = () => pendingOnboarding() !== undefined;

/** Primer paso de quien entró con Google: estado, envío y a dónde va al terminar. */
export function useOnboarding(returnTo: string | undefined) {
  const queryClient = useQueryClient();
  const router = useRouter();
  const [account] = useState(
    () =>
      pendingOnboarding() ?? { accountId: '', firstNames: '', lastNames: '', isRestarted: false },
  );
  const [tools] = useState(() => createTools(account.accountId));
  const { remember, submission } = tools;
  const form = useForm<OnboardingFormValues>({
    defaultValues: initialForm(account),
    resolver: tools.resolver,
    mode: 'onTouched',
    shouldFocusError: false,
  });
  const isBusy = useRef(false);
  const isShown = useRef(false);
  const [isSending, setIsSending] = useState(false);
  const [notice, setNotice] = useState<Notice>();
  const [focused, setFocused] = useState<{ field: FieldName | undefined }>();
  useBlocker({ shouldBlockFn: isPending, enableBeforeUnload: false });

  // Después de dibujar: mientras se envía, los campos no reciben el foco.
  useEffect(() => {
    if (focused?.field) document.getElementById(focused.field)?.focus();
  }, [focused]);

  useEffect(() => {
    isShown.current = true;
    return () => {
      isShown.current = false;
    };
  }, []);

  // Las dos salidas, terminar y usar otra cuenta, se bajan desde ahora: sin red, igual se abren.
  useEffect(() => {
    const { pathname } = new URL(signedInRoute(returnTo), window.location.origin);
    const nextRoutes = router.getMatchedRoutes(pathname)[0];
    for (const route of [...nextRoutes, router.routesByPath['/login']]) {
      router.loadRouteChunk(route)?.catch(() => undefined);
    }
  }, [router, returnTo]);

  async function finish(isCreated: boolean) {
    finishOnboarding(account.accountId);
    if (isCreated) {
      void localePreference.startAccount(submission.sentLocale ?? currentLocale(), currentLocale());
    } else void localePreference.openAccount();
    await setAccountNotice(queryClient, null);
    router.history.replace(signedInRoute(returnTo));
  }

  /** Marca en su campo lo que la API rechazó. Sigue marcado hasta que la persona lo cambia. */
  function showRejected(names: readonly FieldName[], values: OnboardingFormValues) {
    // La edad y la aceptación no se recuerdan: volver a elegir lo mismo tiene que servir.
    const written = names.filter((name) => name !== 'ageDeclaration' && name !== 'acceptLegal');
    remember({
      rejected: Object.fromEntries(written.map((name) => [name, valueOf(values, name)])),
    });
    for (const name of names) {
      form.setError(name, toFieldError({ problem: 'field_rejected', details: [] }));
    }
    setFocused({ field: firstOf(names) });
  }

  /** Devuelve `true` si la persona ya sale de aquí. */
  async function send(values: OnboardingFormValues): Promise<boolean> {
    const outcome = await submission.submit({
      compose: (_token, locale) => JSON.stringify(toGoogleRegistration(values, locale)),
      locale: currentLocale(),
      // Aquí no hay Turnstile.
      nextToken: () => Promise.resolve(''),
    });
    const reply = replyOf(outcome);
    if (reply.kind === 'signed_out') {
      // La ruta pide entrar otra vez. Aquí no sirve el diálogo: su cuenta no tiene contraseña.
      await router.invalidate();
      // Entró otra cuenta a la que también le falta el paso: empieza de nuevo, salvo que ya lo vea.
      if (isShown.current && isPending()) restartTab();
      return true;
    }
    // Entró otra cuenta a la que también le falta el paso. Si ya lo ve, no se toca lo que escribe.
    const pending = pendingOnboarding();
    if (pending && pending.accountId !== account.accountId) {
      if (isShown.current) restartTab();
      return true;
    }
    // Cerró la sesión mientras esperaba: la respuesta ya no es para lo que se ve.
    if (tabAccount() !== account.accountId) return true;
    switch (reply.kind) {
      case 'done':
      case 'already_done':
        await finish(reply.kind === 'done');
        return true;
      case 'phone_taken':
        remember({ takenPhone: phoneOf(values) });
        await form.trigger('phoneNumber');
        setFocused({ field: 'phoneNumber' });
        return false;
      default:
        setNotice(reply);
        if (reply.kind === 'form_rejected') showRejected(reply.fields, values);
        return false;
    }
  }

  async function submitOnce(values: OnboardingFormValues) {
    // Sin conexión no se intenta: lo escrito sigue aquí.
    if (isBusy.current || !navigator.onLine) return;
    isBusy.current = true;
    setIsSending(true);
    setNotice(undefined);
    // Al salir sigue ocupado mientras se baja la pantalla siguiente.
    if (await send(values)) return;
    isBusy.current = false;
    setIsSending(false);
  }

  return {
    account,
    form,
    isSending,
    notice,
    submit: () =>
      void form.handleSubmit(submitOnce, (errors) => {
        setFocused({ field: firstOf(Object.keys(errors)) });
      })(),
    /** Con la sesión abierta, "/login" la traería de vuelta aquí: primero la cierra. */
    leaveTo: (search: { returnTo?: string | undefined }) => {
      logOut();
      void router.navigate({ to: '/login', search });
    },
  };
}
