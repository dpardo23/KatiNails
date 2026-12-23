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

function IssueText({ name, issue }: { name: FieldName; issue: FieldIssue }) {
  const { t, i18n } = useTranslation();
  // Solo este texto lleva un enlace. Los demás pueden traer lo que escribió la persona: van tal cual.
  if (issue.problem === 'email_taken') {
    return <Trans i18nKey="errors.emailTaken" components={{ login: <LoginLink /> }} />;
  }
  return issueText(issue, name, t, i18n.language);
}

/** Error debajo del campo. El contenedor siempre está para que el lector de pantalla lo anuncie. */
export function FieldError({ name, issue }: Props) {
  return (
    <div id={errorId(name)} aria-live="polite">
      {issue ? (
        <div className="enter mt-1.5 flex gap-2 text-danger">
          <AlertIcon className="icon-line" />
          <p className="min-w-0 text-pretty wrap-anywhere">
            <IssueText name={name} issue={issue} />
          </p>
        </div>
      ) : null}
    </div>
  );
}
