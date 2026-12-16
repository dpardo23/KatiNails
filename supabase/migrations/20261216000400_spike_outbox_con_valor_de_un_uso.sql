-- Spike T-02, ADR-0065: el outbox no manda secretos por pg_net.
-- Cada evento lleva un valor al azar de un solo uso, que cambia en cada reintento.
alter table public.outbox add column dispatch_nonce text;

create or replace function private.dispatch_outbox(outbox_id bigint)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  nonce text := encode(extensions.gen_random_bytes(32), 'hex');
  url text;
  request_id bigint;
begin
  -- La dirección no es secreta: vive en Vault solo para no fijarla en la migración.
  select decrypted_secret into url from vault.decrypted_secrets where name = 'outbox_dispatch_url';
  update public.outbox set dispatch_nonce = nonce where id = outbox_id;
  select net.http_post(
    url := url,
    body := jsonb_build_object('outbox_id', outbox_id, 'nonce', nonce),
    headers := jsonb_build_object('Content-Type', 'application/json')
  ) into request_id;
  update public.outbox set attempts = attempts + 1, last_request_id = request_id where id = outbox_id;
  return request_id;
end;
$$;

select vault.update_secret(id, 'retirado') from vault.secrets where name = 'outbox_dispatch_token';
delete from vault.secrets where name = 'outbox_dispatch_token';
