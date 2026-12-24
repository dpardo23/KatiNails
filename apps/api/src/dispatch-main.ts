import { createLocalMailer } from './adapters/mail/local-mailer.ts';
import { createResendMailer } from './adapters/mail/resend-mailer.ts';
import { createOutboxReader } from './adapters/postgres/outbox-reader.ts';
import { loadDispatchConfig } from './config.ts';
import { createDispatchApp } from './dispatch-app.ts';
import { createEmailCodes } from './email-codes.ts';
import { logDependencies, type Runtime } from './runtime.ts';

/** Arma `outbox-dispatch` con sus adaptadores reales. */
export function createOutboxDispatch({ env, runInBackground }: Runtime) {
  const config = loadDispatchConfig(env);
  return createDispatchApp({
    outbox: createOutboxReader(config),
    codes: createEmailCodes(config.supabaseSecretKey),
    mailer: config.resend ? createResendMailer(config.resend) : createLocalMailer(),
    ...logDependencies(config, runInBackground),
  });
}
