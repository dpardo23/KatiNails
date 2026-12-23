import { checkPassword, missingPasswordRules, PASSWORD_RULES } from '@katinails/domain';
import { useState } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { EyeIcon, EyeOffIcon } from '../../components/icons.tsx';
import type { RegisterFormValues } from './form-values.ts';
import { issueText } from './messages.ts';
import { findIssues } from './resolver.ts';
import { TextField } from './TextField.tsx';
import { useFieldIssue } from './use-form-field.ts';

const STATUS_ID = 'password-status';
const HINT_ID = 'password-hint';
const nothingKnown = { isBreached: () => false };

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
          className="h-1.5 flex-1 rounded-full bg-line-soft transition-colors duration-(--duration-base) data-[lit=true]:bg-warning-icon data-[lit=true]:data-ready:bg-success"
          data-ready={isReady || undefined}
        />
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
  const issue = findIssues(values, nothingKnown).password;
  const text = issue ? issueText(issue, 'password', t, i18n.language) : t('register.passwordReady');
  return (
    <>
      <PasswordBar values={values} isValid={!shown} />
      {/* Una sola línea: si el error ya lo dice arriba, aquí no se repite. */}
      <p id={STATUS_ID} role="status" className={issue ? 'field-hint' : 'field-hint text-success'}>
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
  const [isVisible, setIsVisible] = useState(false);
  const Eye = isVisible ? EyeOffIcon : EyeIcon;
  return (
    <TextField
      name="password"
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
  );
}
