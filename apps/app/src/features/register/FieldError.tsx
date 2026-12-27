import { Trans, useTranslation } from 'react-i18next';
import { ErrorReveal } from '../../components/ErrorReveal.tsx';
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

/** Error de un campo del registro. */
export function FieldError({ name, issue }: Props) {
  const message = issue && {
    key: [issue.problem, ...issue.details].join(),
    content: <IssueText name={name} issue={issue} />,
  };
  return <ErrorReveal id={errorId(name)} message={message} />;
}
