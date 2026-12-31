import { getRouteApi, useRouter } from '@tanstack/react-router';
import { useCallback, useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { BrandLayout } from '../../components/BrandLayout.tsx';
import { FileTextIcon, SpinnerIcon } from '../../components/icons.tsx';
import { PageTitle } from '../../components/PageTitle.tsx';
import { useOnline } from '../../lib/use-online.ts';
import { DocumentChanges } from './DocumentChanges.tsx';
import { LegalNotice } from './LegalNotice.tsx';
import type { PendingDocument } from './pending-documents.ts';
import { type LegalUpdate, useLegalUpdate } from './use-legal-update.ts';

const route = getRouteApi('/legal-update');

const TITLES = { terms: 'legalUpdate.titleTerms', privacy: 'legalUpdate.titlePrivacy' } as const;

/** Con uno solo, su nombre. Si son varios, o todavía no se sabe, habla de todos. */
function titleOf(documents: readonly PendingDocument[]) {
  const [first, ...others] = documents;
  return first && others.length === 0 ? TITLES[first.document] : 'legalUpdate.titleBoth';
}

function Title({ documents }: { documents: readonly PendingDocument[] }) {
  const { t } = useTranslation();
  const title = t(titleOf(documents));
  return (
    // Con la letra al doble, la palabra más larga todavía entra en un celular angosto.
    <div className="mt-5 text-balance wrap-normal max-md:[--text-title:min(1.5rem,11.5vw)]">
      <PageTitle title={title} tabTitle={t('common.pageTitle', { page: title })} />
    </div>
  );
}

/** El lugar que va a ocupar un documento con dos cambios. */
function Skeleton() {
  return (
    <div aria-hidden="true" className="mt-5 *:rounded *:bg-zone motion-safe:animate-pulse">
      <div className="h-[2lh] w-3/5 text-title" />
      <div className="mt-1 h-[1lh] w-2/5" />
      <div className="mt-5 h-[1lh] w-1/4 text-action" />
      <div className="mt-2 h-[1lh] w-4/5" />
      <div className="mt-2 h-[1lh] w-4/5" />
      <div className="mt-5 h-11 w-3/5" />
      <div className="mt-2.5 h-16 w-full" />
    </div>
  );
}

/** Lo pendiente, o por qué no se puede leer. */
function Content({ update }: { update: LegalUpdate }) {
  const { t } = useTranslation();
  const { documents, hasFailed, notice } = update;
  if (hasFailed) {
    return (
      <>
        <Title documents={[]} />
        <div className="mt-5 mb-2.5">
          <LegalNotice problem={{ kind: 'not_loaded' }} />
        </div>
      </>
    );
  }
  if (!documents) {
    return (
      <>
        <h1 className="sr-only">{t(titleOf([]))}</h1>
        <Skeleton />
      </>
    );
  }
  const isOutdated = notice?.kind === 'outdated';
  return (
    <>
      <Title documents={documents} />
      {/* Arriba: lo que sigue es lo que hay que leer de nuevo. */}
      {isOutdated ? (
        <div className="mt-5 mb-4">
          <LegalNotice problem={notice} />
        </div>
      ) : null}
      <div>
        {documents.map((pending) => (
          <DocumentChanges
            key={pending.document}
            pending={pending}
            isNamed={documents.length > 1}
            isChecked={update.isChecked(pending.document)}
            onToggle={() => {
              update.toggle(pending.document);
            }}
          />
        ))}
      </div>
      {notice && !isOutdated ? (
        <div className="my-2.5">
          <LegalNotice problem={notice} />
        </div>
      ) : null}
    </>
  );
}

function MainButton({ update }: { update: LegalUpdate }) {
  const { t } = useTranslation();
  const isOnline = useOnline();
  const { documents, hasFailed, isReading, isSending } = update;
  if (hasFailed) {
    return (
      <button
        type="button"
        onClick={update.retry}
        disabled={isReading || !isOnline}
        className="button-primary"
      >
        {t('common.tryAgain')}
      </button>
    );
  }
  const isAccepted = documents?.every(({ document }) => update.isChecked(document)) ?? false;
  return (
    <button
      type="submit"
      disabled={!isAccepted || isSending || !isOnline}
      className="button-primary"
    >
      {isSending ? <SpinnerIcon className="size-5 motion-safe:animate-spin" /> : null}
      {t('legalUpdate.submit')}
    </button>
  );
}

/** Lo que cambió en los documentos legales, para aceptarlo. Nunca queda en el historial. */
export function LegalUpdatePage() {
  const { t } = useTranslation();
  const { returnTo = '/' } = route.useSearch();
  const { history } = useRouter();
  const update = useLegalUpdate();
  const isDone = update.documents?.length === 0;

  const leave = useCallback(() => {
    history.replace(returnTo);
  }, [history, returnTo]);

  // Aceptó, o al abrirla ya no había nada pendiente.
  useEffect(() => {
    if (isDone) leave();
  }, [isDone, leave]);

  if (isDone) return null;
  return (
    <BrandLayout>
      <form
        noValidate
        aria-busy={update.isSending}
        onSubmit={(event) => {
          event.preventDefault();
          update.accept();
        }}
        className="wrap-anywhere"
      >
        <span className="flex size-12 items-center justify-center rounded-full bg-selected text-brand">
          <FileTextIcon className="size-6" />
        </span>
        <Content update={update} />
        <div className="sticky-action">
          <MainButton update={update} />
        </div>
        <div className="relative mt-2.5 flex justify-center">
          <button type="button" onClick={leave} className="link">
            {t('legalUpdate.later')}
          </button>
        </div>
      </form>
    </BrandLayout>
  );
}
