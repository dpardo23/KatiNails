-- Un evento cerrado, enviado o descartado, no conserva el código cifrado (ADR-0074).
-- El outbox todavía tiene pocas filas: comprobarlas al agregar la restricción es inmediato.
-- squawk-ignore-file prefer-robust-stmts, constraint-missing-not-valid

set lock_timeout = '5s';
set statement_timeout = '60s';

alter table public.outbox add constraint outbox_closed_without_code_check
  check ((sent_at is null and discard_reason is null) or not payload ? 'sealedCode');
