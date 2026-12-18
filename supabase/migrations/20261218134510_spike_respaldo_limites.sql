-- T-06 · Fase 0: límites del rol backup_reporter (revisión de seguridad de la prueba 39).
-- Pocas conexiones y consultas cortas: si su clave se filtra, no puede gastar los recursos de la base.
begin;
set local lock_timeout = '5s';
set local statement_timeout = '60s';

alter role backup_reporter connection limit 2;
alter role backup_reporter set statement_timeout = '10s';

commit;
