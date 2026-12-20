-- READ-ONLY (v2). SELECT-only catalog capture for objects present on HOSTED but created by no repo migration.
-- Supersedes v1 gaps: adds function owner/ACL/security/config, triggers, unique indexes, grants, RLS policies, comments, dependencies.
-- Run in the Supabase SQL editor or psql; each numbered statement is independent. Output is EVIDENCE, to be reviewed by the owner;
-- never executed as a write. Requires only SELECT on pg_catalog, information_schema and public.admin_control_*.
-- 1) function definitions
select p.proname, pg_get_function_identity_arguments(p.oid) as args, pg_get_functiondef(p.oid) || ';' as ddl
  from pg_proc p
 where p.pronamespace='public'::regnamespace and p.prokind in ('f','p')
   and p.proname in ('kayard_add_inspection_dispute_evidence_atomic','kayard_add_service_job_dispute_evidence_atomic','kayard_admin_approve_action',
     'kayard_admin_authorize_capability','kayard_admin_execute_auction_action','kayard_admin_execute_escrow_action','kayard_admin_execute_identity_action',
     'kayard_admin_execute_listing_action','kayard_admin_execute_payment_action','kayard_admin_get_control_plane','kayard_admin_request_action',
     'kayard_admin_resolve_inspection_dispute_atomic','kayard_admin_resolve_service_job_dispute_atomic','kayard_admin_set_control_state',
     'kayard_admin_set_provider_status','kayard_audit_logs_append_only','kayard_create_private_listing_atomic','kayard_create_support_ticket_atomic',
     'kayard_escrow_eligibility','kayard_get_inspection_quote','kayard_get_inspection_report_access','kayard_open_inspection_dispute_atomic',
     'kayard_open_service_job_dispute_atomic','kayard_purchase_inspection_report_download','kayard_transition_service_job_atomic')
 order by 1,2;
-- 2) function owner, security mode, config, ACL, comment
select p.proname, pg_get_userbyid(p.proowner) as owner, p.prosecdef as security_definer, p.proconfig, p.proacl::text as acl, obj_description(p.oid,'pg_proc') as comment
  from pg_proc p
 where p.pronamespace='public'::regnamespace and p.proname like 'kayard\_admin\_%' escape '\' or p.proname='kayard_audit_logs_append_only'
 order by 1;
-- 3) triggers that use the hosted-only functions (e.g. trg_audit_logs_append_only)
select t.tgname, t.tgrelid::regclass::text as on_table, t.tgenabled, pg_get_triggerdef(t.oid) as ddl
  from pg_trigger t join pg_proc p on p.oid=t.tgfoid
 where not t.tgisinternal and p.pronamespace='public'::regnamespace and p.proname like 'kayard\_%' escape '\' order by 1;
-- 4) hosted-only table DDL (columns)
select c.relname, 'CREATE TABLE IF NOT EXISTS public.'||c.relname||E' (\n'||
  (select string_agg('  '||quote_ident(a.attname)||' '||format_type(a.atttypid,a.atttypmod)||case when a.attnotnull then ' NOT NULL' else '' end||
     coalesce(' DEFAULT '||pg_get_expr(d.adbin,d.adrelid),''), E',\n' order by a.attnum)
   from pg_attribute a left join pg_attrdef d on d.adrelid=a.attrelid and d.adnum=a.attnum
   where a.attrelid=c.oid and a.attnum>0 and not a.attisdropped)||E'\n);' as ddl, c.relrowsecurity as rls_enabled, c.relforcerowsecurity as rls_forced, c.relacl::text as acl
  from pg_class c
 where c.relnamespace='public'::regnamespace and c.relkind='r'
   and c.relname in ('admin_action_requests','admin_control_registry','admin_control_state','auction_integrity_flags','auction_risk_profiles','bid_logs','transactions')
 order by 1;
-- 5) constraints (PK, FK, unique, check)
select conrelid::regclass::text as tbl, conname, contype, pg_get_constraintdef(oid) as def from pg_constraint
 where conrelid in (select oid from pg_class where relnamespace='public'::regnamespace and relname in ('admin_action_requests','admin_control_registry','admin_control_state','auction_integrity_flags','auction_risk_profiles','bid_logs','transactions'))
 order by 1,2;
-- 6) ALL indexes including primary/unique
select tablename, indexname, indexdef from pg_indexes where schemaname='public'
 and tablename in ('admin_action_requests','admin_control_registry','admin_control_state','auction_integrity_flags','auction_risk_profiles','bid_logs','transactions') order by 1,2;
-- 7) RLS policies
select tablename, policyname, permissive, roles::text, cmd, qual, with_check from pg_policies where schemaname='public'
 and tablename in ('admin_action_requests','admin_control_registry','admin_control_state','auction_integrity_flags','auction_risk_profiles','bid_logs','transactions') order by 1,2;
-- 8) row counts only (no row contents) for the 7 tables via planner/stat estimates
select relname, n_live_tup from pg_stat_user_tables where schemaname='public'
 and relname in ('admin_action_requests','admin_control_registry','admin_control_state','auction_integrity_flags','auction_risk_profiles','bid_logs','transactions') order by 1;
-- 9) control-plane seed rows (configuration, not personal data)
select * from public.admin_control_registry order by domain, capability;
-- 10)
select * from public.admin_control_state;
-- 11) objects that depend on the hosted-only functions (views/policies/triggers/defaults)
select distinct d.classid::regclass::text as dependent_catalog, d.objid, p.proname as depends_on
  from pg_depend d join pg_proc p on p.oid=d.refobjid
 where d.refclassid='pg_proc'::regclass and p.pronamespace='public'::regnamespace and p.proname like 'kayard\_%' escape '\'
   and d.deptype='n' order by 3,1;
