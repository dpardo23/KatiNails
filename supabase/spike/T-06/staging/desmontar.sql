-- Borra todo lo que cargó la migración del spike T-06 en staging. Staging vuelve a como estaba.
drop view if exists public.site_services, public.site_addons, public.site_membership_plans, public.site_gift_packages;
drop table if exists public.services, public.addons, public.membership_plans, public.gift_packages,
  public.client_profiles, public.backup_runs cascade;
revoke all on schema public from backup_reporter;
drop role if exists backup_reporter;
-- Si alguna vez se cargó con `supabase db push`, borra también su registro en el historial de migraciones.
delete from supabase_migrations.schema_migrations where version in ('20261217215555', '20261218134510');
