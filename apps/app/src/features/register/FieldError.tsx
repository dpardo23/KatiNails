import { Trans, useTranslation } from 'react-i18next';
import { AlertIcon } from '../../components/icons.tsx';
import type { FieldName } from './form-values.ts';
import { LoginLink } from './LoginLink.tsx';
import { type FieldProblem, problemMessage } from './messages.ts';
import { errorId } from './use-form-field.ts';

interface Props {
  name: FieldName;
  problem: FieldProblem | undefined;
}

/** Error debajo del campo. El contenedor siempre está para que el lector de pantalla lo anuncie. */
export function FieldError({ name, problem }: Props) {
  const { t } = useTranslation();
  return (
    <div id={errorId(name)} aria-live="polite">
      {problem ? (
        <div className="mt-2 flex gap-2 text-danger">
          <AlertIcon className="mt-0.5 size-5 shrink-0" />
          <div>
            <p>
              <Trans i18nKey={problemMessage(problem)} components={{ login: <LoginLink /> }} />
            </p>
            {problem === 'phone_taken' ? <p>{t('errors.phoneTakenSalon')}</p> : null}
          </div>
        </div>
      ) : null}
    </div>
  );
}
