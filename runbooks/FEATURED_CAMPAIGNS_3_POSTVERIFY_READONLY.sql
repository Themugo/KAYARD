-- Featured campaigns, step 3 of 3: POST-VERIFY. READ-ONLY. Every row should say ok = true.
select 'campaign table' as check, to_regclass('public.featured_vehicle_campaigns') is not null as ok;
select 'history table' as check, to_regclass('public.featured_vehicle_campaign_history') is not null as ok;
select 'no-overlap constraint' as check, exists(select 1 from pg_constraint where conname='featured_campaign_no_overlap') as ok;
select 'period check' as check, exists(select 1 from pg_constraint where conname='featured_campaign_period') as ok;
select 'RLS on both tables' as check, count(*) = 2 as ok from pg_class where relname in ('featured_vehicle_campaigns','featured_vehicle_campaign_history') and relrowsecurity;
select 'anon/authenticated have no access' as check,
  not has_table_privilege('anon','public.featured_vehicle_campaigns','SELECT') and not has_table_privilege('authenticated','public.featured_vehicle_campaigns','SELECT') as ok;
select 'row count (informational)' as check, count(*) as n from public.featured_vehicle_campaigns;
