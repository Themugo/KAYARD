-- READ-ONLY. Run after applying 20261214100000. Every row must be true.
select 'columns' as check, count(*) = 2 as ok from information_schema.columns
  where table_schema='public' and table_name='users' and column_name in ('email_bounced_at','email_bounce_reason')
union all select 'functions', count(*) = 5 from pg_proc p join pg_namespace n on n.oid=p.pronamespace
  where n.nspname='public' and p.proname in ('kayard_mark_email_bounced','kayard_unverified_purge_blocker','kayard_purge_unverified_account','kayard_unverified_candidates','kayard_purge_expired_unverified_accounts')
union all select 'not callable by anon/authenticated', not bool_or(has_function_privilege(r, p.oid, 'EXECUTE'))
  from pg_proc p join pg_namespace n on n.oid=p.pronamespace, unnest(array['anon','authenticated']) r
  where n.nspname='public' and p.proname in ('kayard_mark_email_bounced','kayard_unverified_purge_blocker','kayard_purge_unverified_account','kayard_unverified_candidates','kayard_purge_expired_unverified_accounts');
-- Dry run: who WOULD be removed (read-only, emails masked). Review before the backend job is deployed.
select email_masked, role, created_at, issued_at, expired, email_bounced_at, purge_blocker from public.kayard_unverified_candidates(6, 200);
