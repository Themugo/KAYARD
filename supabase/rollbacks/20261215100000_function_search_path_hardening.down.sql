-- Rollback of function search_path hardening: removes the per-function search_path setting (restores the previous, mutable behaviour).
DO $$
DECLARE sig text;
BEGIN
  FOREACH sig IN ARRAY ARRAY[
    'public.gov__derive_legacy_status(text,text,text)','public.gov__kind_for_role(text)','public.gov__legacy_access(text,boolean,timestamptz)',
    'public.gov__legacy_reg_state(text)','public.gov__staff_roles()','public.kayad_append_only_guard()','public.kayad_cars_listing_number_immutable()',
    'public.kayad_dealer_teams_employment_sync()','public.kayad_employment_events_immutable()','public.kayad_lock_published_auction_setup()',
    'public.update_auction_outcome_updated_at()','public.update_auction_setup_updated_at()'
  ] LOOP
    IF to_regprocedure(sig) IS NOT NULL THEN EXECUTE format('ALTER FUNCTION %s RESET search_path', sig); END IF;
  END LOOP;
END $$;
