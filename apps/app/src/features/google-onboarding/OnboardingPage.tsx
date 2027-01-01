import { FIRST_NAMES_MAX_LENGTH, LAST_NAMES_MAX_LENGTH } from '@katinails/domain';
import { getRouteApi } from '@tanstack/react-router';
import { FormProvider, useWatch } from 'react-hook-form';
import { Trans, useTranslation } from 'react-i18next';
import { BrandLayout } from '../../components/BrandLayout.tsx';
import { SpinnerIcon, UserIcon, WarningIcon } from '../../components/icons.tsx';
import { PageTitle } from '../../components/PageTitle.tsx';
import { keepFocus, leaveField } from '../../lib/keep-focus.ts';
import { useOnline } from '../../lib/use-online.ts';
import { AgeField, LegalField } from '../register/ChoiceFields.tsx';
import { TextField } from '../register/TextField.tsx';
import { OnboardingNotice } from './OnboardingNotice.tsx';
import { PhoneField } from './PhoneField.tsx';
import { useOnboarding } from './use-onboarding.ts';

const route = getRouteApi('/complete-profile');

/** Nombre y, debajo, por qué está aquí. El lector de pantalla lee las dos cosas al llegar. */
function Heading({ name, isRestarted }: { name: string; isRestarted: boolean }) {
  const { t } = useTranslation();
  const titleNoName = t('googleOnboarding.titleNoName');
  return (
    <>
      <div className="text-balance wrap-anywhere">
        <PageTitle
          title={name ? t('googleOnboarding.title', { name }) : titleNoName}
          // Sin su nombre: queda en el historial del navegador.
          tabTitle={t('common.pageTitle', { page: titleNoName })}
          describedBy="onboarding-reason"
        />
      </div>
      {isRestarted ? (
        <div className="notice notice-warning mt-4 flex gap-3">
          <WarningIcon className="icon-line text-warning" />
          <p id="onboarding-reason" className="min-w-0 text-pretty">
            <Trans
              i18nKey="googleOnboarding.accountRestarted"
              components={{ strong: <strong className="block font-semibold text-warning" /> }}
            />
          </p>
        </div>
      ) : (
        <p id="onboarding-reason" className="mt-1 text-muted">
          {t('googleOnboarding.intro')}
        </p>
      )}
    </>
  );
}

/** Primer paso de quien entró con Google: sus datos, su edad y los documentos. */
export function OnboardingPage() {
  const { t } = useTranslation();
  const { returnTo } = route.useSearch();
  const { account, form, isSending, notice, submit, leaveTo } = useOnboarding(returnTo);
  const hasAccepted = useWatch({ control: form.control, name: 'acceptLegal' });
  const isOnline = useOnline();
  const signIn = () => {
    leaveTo({ returnTo });
  };
  return (
    <FormProvider {...form}>
      <BrandLayout isLong>
        <form
          noValidate
          aria-busy={isSending}
          onSubmit={(event) => {
            event.preventDefault();
            submit();
          }}
        >
          <Heading name={account.firstNames.trim()} isRestarted={account.isRestarted} />
          {/* Mientras se envía no se edita: la respuesta habla de lo que se envió. */}
          <div inert={isSending} className="mt-4 grid gap-4">
            <div className="grid items-start gap-4 md:grid-cols-2">
              <TextField
                name="firstNames"
                icon={UserIcon}
                autoComplete="given-name"
                maxLength={FIRST_NAMES_MAX_LENGTH}
                required
              />
              <TextField
                name="lastNames"
                icon={UserIcon}
                autoComplete="family-name"
                maxLength={LAST_NAMES_MAX_LENGTH}
                required
              />
            </div>
            <PhoneField onLogin={signIn} />
            {/* eslint-disable-next-line jsx-a11y-x/click-events-have-key-events, jsx-a11y-x/no-static-element-interactions -- no es un control: solo evita que el error del campo anterior mueva la casilla en medio del toque */}
            <div onMouseDown={keepFocus} onClick={leaveField}>
              <AgeField />
              <div className="mt-2.5">
                <LegalField />
              </div>
            </div>
          </div>
          <div className="mt-2.5 space-y-3">
            {notice ? <OnboardingNotice notice={notice} onLogin={signIn} /> : null}
            <button
              type="submit"
              onMouseDown={keepFocus}
              disabled={!hasAccepted || isSending || !isOnline}
              className="button-primary"
            >
              {isSending ? <SpinnerIcon className="size-5 motion-safe:animate-spin" /> : null}
              {t('googleOnboarding.submit')}
            </button>
          </div>
          <div className="mt-2.5 flex justify-center">
            <button
              type="button"
              onMouseDown={keepFocus}
              onClick={() => {
                leaveTo({});
              }}
              className="link"
            >
              {t('googleOnboarding.otherAccount')}
            </button>
          </div>
        </form>
      </BrandLayout>
    </FormProvider>
  );
}
