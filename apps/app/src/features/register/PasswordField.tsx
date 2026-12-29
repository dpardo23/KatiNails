import { useState } from 'react';
import { useFormContext, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { LockIcon } from '../../components/icons.tsx';
import { NewPasswordHelp, PASSWORD_HELP_IDS } from '../../components/NewPasswordHelp.tsx';
import { PasswordEye } from '../../components/PasswordEye.tsx';
import type { RegisterFormValues } from './form-values.ts';
import { issueText } from './messages.ts';
import { findIssues } from './resolver.ts';
import { TextField } from './TextField.tsx';
import { useFieldIssue } from './use-form-field.ts';

function PasswordHelp() {
  const { t, i18n } = useTranslation();
  const { control, getValues } = useFormContext<RegisterFormValues>();
  // Las reglas miran también el nombre y el correo.
  useWatch({ control });
  const values = getValues();
  const { issue: shown } = useFieldIssue('password');
  const issue = findIssues(values).password;
  return (
    <NewPasswordHelp
      password={values.password}
      problem={issue && issueText(issue, 'password', t, i18n.language)}
      hasError={shown !== undefined}
    />
  );
}

export function PasswordField({ onLeave }: { onLeave: () => void }) {
  const { getValues } = useFormContext<RegisterFormValues>();
  const [isVisible, setIsVisible] = useState(false);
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
        help={{ ids: PASSWORD_HELP_IDS, content: <PasswordHelp /> }}
        action={
          <PasswordEye
            isVisible={isVisible}
            onToggle={() => {
              setIsVisible(!isVisible);
            }}
          />
        }
      />
    </>
  );
}
