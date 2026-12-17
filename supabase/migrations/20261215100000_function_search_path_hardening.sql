-- Function search_path hardening (2026-12-15) — clears the 12 hosted advisor WARNs `function_search_path_mutable`.
-- Scope: exactly the 12 application-owned functions that carry no `SET search_path` on hosted (all SECURITY INVOKER; the remaining
-- mutable-search_path functions in `public` belong to the btree_gist extension and are not touched).
-- Effect: metadata only (ALTER FUNCTION ... SET). No bodies, no grants, no data change. Each statement is skipped if the function does not exist,
-- so the migration is replay-safe on a database that does not yet have the function.
-- Rollback: supabase/rollbacks/20261215100000_function_search_path_hardening.down.sql
-- Do NOT apply to hosted without owner approval (see docs/database-remediation/DATABASE-RECONCILIATION.md).
DO $$
DECLARE sig text;
BEGIN
  FOREACH sig IN ARRAY ARRAY[
    'public.gov__derive_legacy_status(text,text,text)',
    'public.gov__kind_for_role(text)',
    'public.gov__legacy_access(text,boolean,timestamptz)',
    'public.gov__legacy_reg_state(text)',
    'public.gov__staff_roles()',
    'public.kayad_append_only_guard()',
    'public.kayad_cars_listing_number_immutable()',
    'public.kayad_dealer_teams_employment_sync()',
    'public.kayad_employment_events_immutable()',
    'public.kayad_lock_published_auction_setup()',
    'public.update_auction_outcome_updated_at()',
    'public.update_auction_setup_updated_at()'
  ] LOOP
    IF to_regprocedure(sig) IS NOT NULL THEN
      EXECUTE format('ALTER FUNCTION %s SET search_path = public, pg_temp', sig);
    END IF;
  END LOOP;
END $$;
