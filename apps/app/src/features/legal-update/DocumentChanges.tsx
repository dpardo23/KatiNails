import { useId } from 'react';
import { useTranslation } from 'react-i18next';
import { ChoiceRow } from '../../components/ChoiceRow.tsx';
import { DocumentLink } from '../../components/DocumentLink.tsx';
import { CheckIcon } from '../../components/icons.tsx';
import { currentLocale } from '../../i18n/index.ts';
import { formatEffectiveDate, type PendingDocument } from './pending-documents.ts';

const TEXTS = {
  terms: { name: 'legalUpdate.terms', accept: 'legalUpdate.acceptTerms', href: '/terms' },
  privacy: { name: 'legalUpdate.privacy', accept: 'legalUpdate.acceptPrivacy', href: '/privacy' },
} as const;

interface Props {
  pending: PendingDocument;
  /** Con varios documentos, cada uno lleva su nombre. Con uno, ya lo dice el título. */
  isNamed: boolean;
  isChecked: boolean;
  onToggle: () => void;
}

/** Un documento: desde cuándo rige, qué cambió, el texto completo y su casilla. */
export function DocumentChanges({ pending, isNamed, isChecked, onToggle }: Props) {
  const { t } = useTranslation();
  const nameId = useId();
  const locale = currentLocale();
  const { name, accept, href } = TEXTS[pending.document];
  const changes = pending.summary[locale];
  const Subheading = isNamed ? 'h3' : 'h2';
  return (
    <section
      aria-labelledby={isNamed ? nameId : undefined}
      className={
        isNamed ? 'mt-6 not-first:border-t not-first:border-line-soft not-first:pt-6' : undefined
      }
    >
      {isNamed ? (
        <h2 id={nameId} className="text-action font-semibold">
          {t(name)}
        </h2>
      ) : null}
      <p className="mt-1 text-muted">
        {t('legalUpdate.effective', { date: formatEffectiveDate(pending.effective_at, locale) })}
      </p>
      {changes.length > 0 ? (
        <>
          <Subheading className="mt-5 text-action font-semibold">
            {t('legalUpdate.whatChanged')}
          </Subheading>
          {/* eslint-disable-next-line jsx-a11y-x/no-redundant-roles -- sin viñetas, Safari deja de anunciarla como lista */}
          <ul role="list" className="mt-2 grid gap-2">
            {changes.map((change, index) => (
              <li key={index} className="flex gap-2.5">
                <CheckIcon className="icon-line text-brand" />
                <span className="min-w-0 text-pretty">{change}</span>
              </li>
            ))}
          </ul>
        </>
      ) : null}
      <DocumentLink href={href} className="link mt-5">
        {t('legalUpdate.readFull')}
      </DocumentLink>
      <div className="mt-2.5">
        <ChoiceRow type="checkbox" look="centered" required checked={isChecked} onChange={onToggle}>
          {t(accept)}
        </ChoiceRow>
      </div>
    </section>
  );
}
