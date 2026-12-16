-- Spike T-02, ADR-0065 regla 6: lo que llama a pg_net no lee Vault. La dirección no es secreta.
create table private.settings (
  key text primary key,
  value text not null
);
revoke all on private.settings from public, anon, authenticated, api_writer;

insert into private.settings
select 'outbox_dispatch_url', decrypted_secret from vault.decrypted_secrets where name = 'outbox_dispatch_url';
delete from vault.secrets where name = 'outbox_dispatch_url';

create or replace function private.dispatch_outbox(outbox_id bigint)
returns bigint
language plpgsql
security definer
set search_path = ''
as $$
declare
  nonce text := encode(extensions.gen_random_bytes(32), 'hex');
  url text := (select s.value from private.settings s where s.key = 'outbox_dispatch_url');
  request_id bigint;
begin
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
