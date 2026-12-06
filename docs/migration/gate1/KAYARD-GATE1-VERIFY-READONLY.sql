-- READ-ONLY verification for Gate 1. Run before and after. Changes nothing.
-- 1. The four target functions
select p.oid::regprocedure::text as signature,
       p.prosecdef as security_definer,
       p.proacl::text as acl,
       exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a where a.grantee = 0 and a.privilege_type = 'EXECUTE') as public_exec,
       has_function_privilege('anon', p.oid, 'EXECUTE') as anon_exec,
       has_function_privilege('authenticated', p.oid, 'EXECUTE') as authenticated_exec,
       has_function_privilege('service_role', p.oid, 'EXECUTE') as service_role_exec
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public'
  and p.proname in ('kayad_create_lead_atomic','kayad_listing_manually_sold','kayad_transition_lead_atomic','kayad_transition_purchase_outcome_atomic')
order by 1;
-- 2. Any non-trigger kayad_* function still client-executable (expected: 0 rows after Gate 1)
select p.oid::regprocedure::text as still_exposed
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname like 'kayad\_%' and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype
  and (has_function_privilege('anon', p.oid, 'EXECUTE') or has_function_privilege('authenticated', p.oid, 'EXECUTE'));
-- 3. Unchanged-scope check: total kayad_* functions (expected 88) and those without service_role (expected 9 before AND after Gate 1)
select count(*) as kayad_funcs,
       count(*) filter (where not has_function_privilege('service_role', p.oid, 'EXECUTE')) as no_service_role
from pg_proc p join pg_namespace n on n.oid = p.pronamespace
where n.nspname = 'public' and p.proname like 'kayad\_%' and p.prokind = 'f' and p.prorettype <> 'trigger'::regtype;
-- 4. Guard triggers still intact
select tgrelid::regclass::text as tbl, tgname, tgenabled from pg_trigger
where not tgisinternal and tgname in ('trg_escrow_listing_sale_guard','trg_settlement_listing_sale_guard');
