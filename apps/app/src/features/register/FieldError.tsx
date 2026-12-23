import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { AlertIcon } from '../../components/icons.tsx';
import type { FieldName } from './form-values.ts';
import { LoginLink } from './LoginLink.tsx';
import { type FieldIssue, issueText } from './messages.ts';
import { errorId } from './use-form-field.ts';

interface Props {
  name: FieldName;
  issue: FieldIssue | undefined;
}

const isSameIssue = (issue: FieldIssue, other: FieldIssue | undefined) =>
  issue.problem === other?.problem && issue.details.join() === other.details.join();

function IssueText({ name, issue }: { name: FieldName; issue: FieldIssue }) {
  const { t, i18n } = useTranslation();
  // Solo este texto lleva un enlace. Los demás pueden traer lo que escribió la persona: van tal cual.
  if (issue.problem === 'email_taken') {
    return <Trans i18nKey="errors.emailTaken" components={{ login: <LoginLink /> }} />;
  }
  return issueText(issue, name, t, i18n.language);
}

/**
 * Error debajo del campo. El contenedor siempre está para que el lector de pantalla lo anuncie. Al
 * corregir, el último error se queda hasta que termina de cerrarse.
 */
export function FieldError({ name, issue }: Props) {
  const [last, setLast] = useState(issue);
  if (issue && !isSameIssue(issue, last)) setLast(issue);
  const shown = issue ?? last;
  return (
    <div id={errorId(name)} aria-live="polite">
      {shown ? (
        <div
          className="reveal"
          data-leaving={!issue}
          onTransitionEnd={() => {
            if (!issue) setLast(undefined);
          }}
        >
          {/* El margen del recorte deja ver entero el anillo de foco del enlace. */}
          <div className="min-h-0 overflow-clip [overflow-clip-margin:0.5rem]">
            <div className="flex gap-2 pt-1.5 text-danger">
              <AlertIcon className="icon-line" />
              <p className="min-w-0 text-pretty wrap-anywhere">
                <IssueText name={name} issue={shown} />
              </p>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
