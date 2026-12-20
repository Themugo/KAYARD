-- FIRST-DEALER READINESS CHECK. READ-ONLY (SELECT only). Run on HOSTED (Supabase SQL editor). Every row should say ok = true.
-- Rows marked (info) are informational. A false row names the migration/runbook that provides it.
select * from (
-- 1. Account creation
select 1 n, 'signup: kayard_register_identity_atomic exists (migration 20261122200000 / 20261206090000)' chk, exists(select 1 from pg_proc where proname='kayard_register_identity_atomic' and pronamespace='public'::regnamespace) ok
union all select 1, 'signup: unique normalised email index', to_regclass('public.uq_users_email_normalized') is not null
union all select 1, 'signup: refresh-token rotation function', exists(select 1 from pg_proc where proname='kayard_rotate_refresh_token' and pronamespace='public'::regnamespace)
union all select 1, 'signup: dealer profile auto-created trigger', exists(select 1 from pg_trigger where tgname='trg_sync_dealer_profile_from_user' and not tgisinternal)
union all select 1, 'signup: users.email_verified column', exists(select 1 from information_schema.columns where table_schema='public' and table_name='users' and column_name='email_verified')
-- 2. Dealer application and approval
union all select 2, 'dealer: dealers.'||c, exists(select 1 from information_schema.columns where table_schema='public' and table_name='dealers' and column_name=c)
  from unnest(array['business_name','location','approved','is_suspended','suspension_reason','onboarding_complete','logo_url']) c
union all select 2, 'dealer: dealer_verifications.'||c, exists(select 1 from information_schema.columns where table_schema='public' and table_name='dealer_verifications' and column_name=c)
  from unnest(array['verification_status','documents','submitted_at','rejection_reason','reviewed_at','reviewed_by','info_requested_at']) c
union all select 2, 'approval: kayard_apply_dealer_verification_atomic exists', exists(select 1 from pg_proc where proname='kayard_apply_dealer_verification_atomic' and pronamespace='public'::regnamespace)
union all select 2, 'approval: only service_role may execute it', has_function_privilege('service_role','public.kayard_apply_dealer_verification_atomic(uuid,text,uuid,text)','execute') and not has_function_privilege('anon','public.kayard_apply_dealer_verification_atomic(uuid,text,uuid,text)','execute') and not has_function_privilege('authenticated','public.kayard_apply_dealer_verification_atomic(uuid,text,uuid,text)','execute')
union all select 2, 'approval: draft-cannot-be-decided guard installed', exists(select 1 from pg_proc where proname='gov__guard_decision_needs_submission')
union all select 2, 'approval: at least one approved admin/superadmin account exists', exists(select 1 from public.users where role in ('admin','superadmin') and status='approved')
-- 3. Listing and release of held listings
union all select 3, 'listing: cars.'||c, exists(select 1 from information_schema.columns where table_schema='public' and table_name='cars' and column_name=c)
  from unnest(array['dealer_id','status','deleted_at','price','title','brand','model','year']) c
union all select 3, 'listing: cars.status allows pending and available', coalesce((select bool_and(pg_get_constraintdef(oid) like '%pending%' and pg_get_constraintdef(oid) like '%available%') from pg_constraint where conrelid='public.cars'::regclass and contype='c' and pg_get_constraintdef(oid) like '%status%'), true)
-- 4. Owner-controlled onboarding policy and email
union all select 4, 'policy: system_settings table exists', to_regclass('public.system_settings') is not null
union all select 4, 'email: communication_deliveries table exists', to_regclass('public.communication_deliveries') is not null
union all select 4, 'email: delivery idempotency index', to_regclass('public.uq_communication_delivery_idempotency') is not null
-- 5. Featuring (optional for the first dealer; needed for admin Featured page)
union all select 5, 'featuring: campaign + history tables', to_regclass('public.featured_vehicle_campaigns') is not null and to_regclass('public.featured_vehicle_campaign_history') is not null
union all select 5, 'featuring: no-overlap constraint', exists(select 1 from pg_constraint where conname='featured_campaign_no_overlap')
-- 6. Data sanity
union all select 6, 'data: no dealer user without a dealers row', not exists(select 1 from public.users u where u.role='dealer' and not exists(select 1 from public.dealers d where d."user"=u.id))
union all select 6, 'data: no duplicate emails (case-insensitive)', not exists(select 1 from public.users group by lower(btrim(email)) having count(*)>1)
) t order by n, chk;
-- (info) current onboarding policy; no row means the default applies (dealer applications open, owner-only decisions):
select 'onboarding policy (info)' as chk, value from public.system_settings where key like '%onboarding%policy%' or key like '%onboarding_policy%';
