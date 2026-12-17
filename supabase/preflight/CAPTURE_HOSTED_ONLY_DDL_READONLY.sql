-- READ-ONLY. Run in the Supabase SQL editor (or psql) against HOSTED to emit the DDL for objects that exist on hosted but are
-- created by NO migration in this repository (see docs/database-remediation/DATABASE-RECONCILIATION.md, DB-02).
-- It only SELECTs from the catalogs. Paste the output into a NEW idempotent migration reviewed by the owner; never run it as a write.
-- 1) hosted-only functions (25): complete CREATE OR REPLACE statements
select pg_get_functiondef(p.oid) || ';' as ddl
  from pg_proc p
 where p.pronamespace = 'public'::regnamespace and p.prokind in ('f','p')
   and p.proname in ('kayad_add_inspection_dispute_evidence_atomic','kayad_add_service_job_dispute_evidence_atomic','kayad_admin_approve_action',
     'kayad_admin_authorize_capability','kayad_admin_execute_auction_action','kayad_admin_execute_escrow_action','kayad_admin_execute_identity_action',
     'kayad_admin_execute_listing_action','kayad_admin_execute_payment_action','kayad_admin_get_control_plane','kayad_admin_request_action',
     'kayad_admin_resolve_inspection_dispute_atomic','kayad_admin_resolve_service_job_dispute_atomic','kayad_admin_set_control_state',
     'kayad_admin_set_provider_status','kayad_audit_logs_append_only','kayad_create_private_listing_atomic','kayad_create_support_ticket_atomic',
     'kayad_escrow_eligibility','kayad_get_inspection_quote','kayad_get_inspection_report_access','kayad_open_inspection_dispute_atomic',
     'kayad_open_service_job_dispute_atomic','kayad_purchase_inspection_report_download','kayad_transition_service_job_atomic')
 order by p.proname;
-- 2) hosted-only tables (7): columns, constraints, indexes, RLS flag
select 'CREATE TABLE IF NOT EXISTS public.' || c.relname || E' (\n' ||
  (select string_agg('  ' || quote_ident(a.attname) || ' ' || format_type(a.atttypid, a.atttypmod) ||
          case when a.attnotnull then ' NOT NULL' else '' end ||
          coalesce(' DEFAULT ' || pg_get_expr(d.adbin, d.adrelid), ''), E',\n' order by a.attnum)
     from pg_attribute a left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
    where a.attrelid = c.oid and a.attnum > 0 and not a.attisdropped) || E'\n);' as ddl,
  (select string_agg('ALTER TABLE public.' || c.relname || ' ADD CONSTRAINT ' || quote_ident(k.conname) || ' ' || pg_get_constraintdef(k.oid) || ';', E'\n')
     from pg_constraint k where k.conrelid = c.oid) as constraints,
  (select string_agg(pg_get_indexdef(i.indexrelid) || ';', E'\n') from pg_index i where i.indrelid = c.oid and not i.indisprimary and not i.indisunique) as indexes,
  'ALTER TABLE public.' || c.relname || ' ENABLE ROW LEVEL SECURITY;' as rls
  from pg_class c
 where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
   and c.relname in ('admin_action_requests','admin_control_registry','admin_control_state','auction_integrity_flags','auction_risk_profiles','bid_logs','transactions')
 order by c.relname;
-- 3) seed rows the control plane depends on (inspect, do not copy blindly): the capability registry and the single control-state row
select * from public.admin_control_registry order by domain, capability;
select * from public.admin_control_state;
