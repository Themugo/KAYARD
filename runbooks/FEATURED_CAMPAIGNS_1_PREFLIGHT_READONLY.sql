-- Featured campaigns, step 1 of 3: PREFLIGHT. READ-ONLY (SELECT only). Run on HOSTED first; nothing is changed.
-- Expected on a project that still shows "Featured campaigns are not set up yet": tables_present = 0.
select 'cars table exists (required, referenced by the new table)' as check, to_regclass('public.cars') is not null as ok;
select 'tables already present' as check, count(*) as n from information_schema.tables where table_schema='public' and table_name in ('featured_vehicle_campaigns','featured_vehicle_campaign_history');
select 'btree_gist installed' as check, exists(select 1 from pg_extension where extname='btree_gist') as installed, exists(select 1 from pg_available_extensions where name='btree_gist') as available;
select 'no-overlap constraint present' as check, exists(select 1 from pg_constraint where conname='featured_campaign_no_overlap') as present;
-- Only meaningful if the table already exists (it will error harmlessly if it does not): overlapping running campaigns that would block the constraint.
-- select a.id, b.id, a.car_id from public.featured_vehicle_campaigns a join public.featured_vehicle_campaigns b on a.car_id=b.car_id and a.id<b.id and not a.paused and not b.paused and tstzrange(a.starts_at,a.ends_at) && tstzrange(b.starts_at,b.ends_at);
