-- Solo para la base local: contraseña de api_login, la misma que usa API_DATABASE_URL en .entorno.
-- Va como verificador SCRAM, no en texto: Postgres guarda en sus registros lo que recibe.
alter role api_login
  password 'SCRAM-SHA-256$4096:a2F0aW5haWxzLWxvY2FsIQ==$pJVmQAuS24K6I6RiTuK4sry6z3Sf1qPQjH9NGL4BIcs=:S4bEeoIRBY6Bmk8KPtK1Vr1fUA93IrCLZJe16doOQbs='; -- gitleaks:allow
