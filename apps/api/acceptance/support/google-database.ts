import { queryJson, text, type WhileFails, whileTableRejects } from './database.ts';

/** Anota que esa cuenta aceptó recibir promociones. */
export async function addConsent(accountId: string): Promise<void> {
  await queryJson(`
    with added as (
      insert into public.consents (user_id, type, granted)
      values (${text(accountId)}, 'promotions', true) returning user_id
    )
    select '1' as result from added`);
}

/** Mientras corre `action`, la base rechaza borrar el contacto con ese correo. */
export const whileContactDeletionFails: WhileFails = (email, action) => {
  const condition = `old.email = ${text(email)}`;
  return whileTableRejects('public.profile_contacts', condition, action, 'invoker', 'delete');
};
