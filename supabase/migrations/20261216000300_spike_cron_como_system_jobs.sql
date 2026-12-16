-- Spike T-02: pg_cron corre como quien programó la tarea (postgres). Para "set local role system_jobs"
-- postgres tiene que ser miembro, sin heredar sus permisos.
grant system_jobs to postgres with inherit false, set true;
