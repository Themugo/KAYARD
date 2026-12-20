-- KAYARD read-only database contract preflight.
-- Run against the intended Supabase project AFTER applying the committed migrations.
-- This script makes no changes. Every row must return passed = true before listing journeys are certified.
WITH checks AS (
  SELECT 'public.cars table' AS contract,
         to_regclass('public.cars') IS NOT NULL AS passed,
         COALESCE(to_regclass('public.cars')::text, 'missing') AS detail
  UNION ALL SELECT 'public.users table', to_regclass('public.users') IS NOT NULL, COALESCE(to_regclass('public.users')::text, 'missing')
  UNION ALL SELECT 'cars.status accepts draft', EXISTS (
    SELECT 1 FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid JOIN pg_namespace n ON n.oid=t.relnamespace
    WHERE n.nspname='public' AND t.relname='cars' AND c.contype='c' AND c.conname='cars_status_check'
      AND pg_get_constraintdef(c.oid) ILIKE '%draft%'
  ), COALESCE((SELECT pg_get_constraintdef(c.oid) FROM pg_constraint c JOIN pg_class t ON t.oid=c.conrelid JOIN pg_namespace n ON n.oid=t.relnamespace WHERE n.nspname='public' AND t.relname='cars' AND c.conname='cars_status_check'), 'cars_status_check missing')
  UNION ALL SELECT 'cars creation idempotency columns', (
    SELECT count(*)=2 FROM information_schema.columns WHERE table_schema='public' AND table_name='cars' AND column_name IN ('creation_idempotency_key','creation_request_hash')
  ), 'requires creation_idempotency_key and creation_request_hash'
  UNION ALL SELECT 'cars listing lifecycle columns', (
    SELECT count(*)=2 FROM information_schema.columns WHERE table_schema='public' AND table_name='cars' AND column_name IN ('listing_number','sold_at')
  ), 'requires listing_number and sold_at'
  UNION ALL SELECT 'owner creation unique index', to_regclass('public.uq_cars_owner_creation_key') IS NOT NULL, COALESCE(to_regclass('public.uq_cars_owner_creation_key')::text,'missing')
  UNION ALL SELECT 'owner listing number unique index', to_regclass('public.uq_cars_owner_listing_number') IS NOT NULL, COALESCE(to_regclass('public.uq_cars_owner_listing_number')::text,'missing')
  UNION ALL SELECT 'users governance columns', (
    SELECT count(*)=2 FROM information_schema.columns WHERE table_schema='public' AND table_name='users' AND column_name IN ('access_state','deletion_state')
  ), 'requires access_state and deletion_state'
  UNION ALL SELECT 'governance publish eligibility function', to_regprocedure('public.gov__dealer_may_publish(uuid)') IS NOT NULL, COALESCE(to_regprocedure('public.gov__dealer_may_publish(uuid)')::text,'missing')
  UNION ALL SELECT 'governance cars publish guard function', to_regprocedure('public.gov__cars_publish_guard()') IS NOT NULL, COALESCE(to_regprocedure('public.gov__cars_publish_guard()')::text,'missing')
  UNION ALL SELECT 'governance publish listing RPC', to_regprocedure('public.gov_publish_listing(uuid,uuid,uuid)') IS NOT NULL, COALESCE(to_regprocedure('public.gov_publish_listing(uuid,uuid,uuid)')::text,'missing')
  UNION ALL SELECT 'atomic dealer listing creation RPC', to_regprocedure('public.kayard_create_dealer_listing_atomic(uuid,jsonb,text,text)') IS NOT NULL, COALESCE(to_regprocedure('public.kayard_create_dealer_listing_atomic(uuid,jsonb,text,text)')::text,'missing')
  UNION ALL SELECT 'dealer listing lifecycle RPC', to_regprocedure('public.kayard_dealer_listing_lifecycle_atomic(uuid,uuid,text,uuid,jsonb)') IS NOT NULL, COALESCE(to_regprocedure('public.kayard_dealer_listing_lifecycle_atomic(uuid,uuid,text,uuid,jsonb)')::text,'missing')
  UNION ALL SELECT 'cars governance publish trigger', EXISTS (
    SELECT 1 FROM pg_trigger tr JOIN pg_class t ON t.oid=tr.tgrelid JOIN pg_namespace n ON n.oid=t.relnamespace
    WHERE n.nspname='public' AND t.relname='cars' AND tr.tgname='trg_gov_cars_publish_guard' AND NOT tr.tgisinternal
  ), 'trg_gov_cars_publish_guard on public.cars'
  UNION ALL SELECT 'listing number assignment trigger', EXISTS (
    SELECT 1 FROM pg_trigger tr JOIN pg_class t ON t.oid=tr.tgrelid JOIN pg_namespace n ON n.oid=t.relnamespace
    WHERE n.nspname='public' AND t.relname='cars' AND tr.tgname='trg_cars_assign_listing_number' AND NOT tr.tgisinternal
  ), 'trg_cars_assign_listing_number on public.cars'
)
SELECT contract, passed, detail FROM checks ORDER BY contract;

-- Governance backfill previews are intentionally read-only and optional until their migrations exist.
-- Dynamic SQL prevents a missing function from aborting the contract report.
-- Review these JSON summaries before invoking either *_apply() function.
DO $$
DECLARE v_result jsonb;
BEGIN
  IF to_regprocedure('public.gov_backfill_dry_run()') IS NOT NULL THEN
    EXECUTE 'SELECT public.gov_backfill_dry_run()' INTO v_result;
    RAISE NOTICE 'governance_backfill_dry_run: %', v_result;
  ELSE
    RAISE NOTICE 'governance_backfill_dry_run: function not installed';
  END IF;

  IF to_regprocedure('public.gov_backfill_repair_drafts_dry_run()') IS NOT NULL THEN
    EXECUTE 'SELECT public.gov_backfill_repair_drafts_dry_run()' INTO v_result;
    RAISE NOTICE 'governance_draft_repair_dry_run: %', v_result;
  ELSE
    RAISE NOTICE 'governance_draft_repair_dry_run: function not installed';
  END IF;
END $$;
