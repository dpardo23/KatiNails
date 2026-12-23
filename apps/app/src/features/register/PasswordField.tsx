import { checkPassword, missingPasswordRules, PASSWORD_RULES } from '@katinails/domain';
import { useState } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { CheckIcon, EyeIcon, EyeOffIcon, LockIcon } from '../../components/icons.tsx';
import type { RegisterFormValues } from './form-values.ts';
import { issueText } from './messages.ts';
import { findIssues } from './resolver.ts';
import { TextField } from './TextField.tsx';
import { useFieldIssue } from './use-form-field.ts';

const STATUS_ID = 'password-status';
const HINT_ID = 'password-hint';

/** Un tramo por regla cumplida, sin orden. Solo se llena entera con una contraseña que vale. */
function PasswordBar({ values, isValid }: { values: RegisterFormValues; isValid: boolean }) {
  const { password, firstNames, lastNames, email } = values;
  const met = PASSWORD_RULES.length - missingPasswordRules(password).length;
  const isReady =
    isValid && checkPassword(password, { names: [firstNames, lastNames], email }).length === 0;
  const lit = isReady ? met : Math.min(met, PASSWORD_RULES.length - 1);
  return (
    <div className="mt-2 flex gap-1.5 lg:mt-2.5" aria-hidden="true" data-testid="password-bar">
      {PASSWORD_RULES.map((rule, index) => (
        <span
          key={rule}
          data-lit={index < lit}
          data-ready={isReady}
          className="group h-1.5 flex-1 overflow-hidden rounded-full bg-line-soft"
        >
          <span className="block h-full origin-left scale-x-0 rounded-full bg-warning-icon transition-[scale,background-color] duration-(--duration-base) ease-smooth group-data-[lit=true]:scale-x-100 group-data-[ready=true]:bg-success" />
        </span>
      ))}
    </div>
  );
}

function PasswordHelp() {
  const { t, i18n } = useTranslation();
  const { control, getValues } = useFormContext<RegisterFormValues>();
  // Las reglas miran también el nombre y el correo.
  useWatch({ control });
  const values = getValues();
  const { issue: shown } = useFieldIssue('password');
  const issue = findIssues(values).password;
  const text = issue ? issueText(issue, 'password', t, i18n.language) : t('register.passwordReady');
  return (
    <>
      <PasswordBar values={values} isValid={!shown} />
      {/* Una sola línea: si el error ya lo dice arriba, aquí no se repite. */}
      <p
        id={STATUS_ID}
        role="status"
        className={issue ? 'field-hint' : 'field-hint flex items-center gap-1 text-success'}
      >
        {issue || shown ? null : <CheckIcon className="pop size-4" />}
        {shown ? null : text}
      </p>
      <p id={HINT_ID} className="mt-1 text-hint text-muted">
        {t('register.passwordHint')}
      </p>
    </>
  );
}

export function PasswordField({ onLeave }: { onLeave: () => void }) {
  const { t } = useTranslation();
  const { getValues } = useFormContext<RegisterFormValues>();
  const [isVisible, setIsVisible] = useState(false);
  const Eye = isVisible ? EyeOffIcon : EyeIcon;
  return (
    <>
      {/* Para que el teléfono guarde la contraseña junto con su correo. */}
      <input type="email" autoComplete="username" value={getValues('email')} readOnly hidden />
      <TextField
        name="password"
        icon={LockIcon}
        type={isVisible ? 'text' : 'password'}
        autoComplete="new-password"
        autoCapitalize="none"
        spellCheck={false}
        required
        onLeave={onLeave}
        help={{ ids: [STATUS_ID, HINT_ID], content: <PasswordHelp /> }}
        action={
          <button
            type="button"
            aria-label={t(isVisible ? 'register.passwordHide' : 'register.passwordShow')}
            aria-controls="password"
            onClick={() => {
              setIsVisible(!isVisible);
            }}
            className="absolute inset-y-0 right-0 flex w-12 cursor-pointer items-center justify-center rounded-lg text-muted hover:text-ink"
          >
            <Eye className="size-6" />
          </button>
        }
      />
    </>
  );
}
