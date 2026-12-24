-- Solo para la base local.
-- cspell:ignore Ohcz
-- Contraseñas de api_login (la misma que usa API_DATABASE_URL en .entorno) y de outbox_dispatcher.
-- Van como verificador SCRAM, no en texto: Postgres guarda en sus registros lo que recibe.
alter role api_login
  password 'SCRAM-SHA-256$4096:a2F0aW5haWxzLWxvY2FsIQ==$pJVmQAuS24K6I6RiTuK4sry6z3Sf1qPQjH9NGL4BIcs=:S4bEeoIRBY6Bmk8KPtK1Vr1fUA93IrCLZJe16doOQbs='; -- gitleaks:allow
alter role outbox_dispatcher
  password 'SCRAM-SHA-256$4096:CqOhczY08sFnOiF0f7J4YA==$wlAutw1gZ7Z0xil0yc2EOj5G22uKMsVZIwKMsIFnO4c=:WDFZx3xyEYowA+f//OqSI4TZSV3K6fw97NvYSPqGaEQ='; -- gitleaks:allow

-- Dirección de outbox-dispatch, vista desde el contenedor de la base.
insert into private.outbox_settings (dispatch_url)
  values ('http://kong:8000/functions/v1/outbox-dispatch') on conflict do nothing;
