-- ROLLBACK for 20261201110000_garage_service_operations.sql. NOT a migration (never auto-applied).
-- Customer-visible data lives in these tables. The script REFUSES to drop them when they hold rows unless the operator explicitly sets
--   SET kayard.allow_data_loss = 'on';   -- only after the owner has accepted that customer requests/estimates will be deleted
-- The columns added to service_jobs and the widened status CHECK are harmless and are left in place (additive; legacy rows unchanged).
BEGIN;
DO $$ BEGIN
  IF current_setting('kayard.allow_data_loss', true) IS DISTINCT FROM 'on' AND (
       (SELECT count(*) FROM garage_estimates) + (SELECT count(*) FROM garage_estimate_items) + (SELECT count(*) FROM garage_job_cards)
     + (SELECT count(*) FROM service_jobs WHERE title IS NOT NULL)) > 0 THEN
    RAISE EXCEPTION 'garage tables hold customer data; set kayard.allow_data_loss = ''on'' only with explicit owner approval' USING ERRCODE = 'P0001';
  END IF;
END $$;
DROP FUNCTION IF EXISTS public.kayard_garage_job_act(UUID, UUID, TEXT, JSONB);
DROP FUNCTION IF EXISTS public.kayard_garage_estimate_save(UUID, UUID, JSONB, INT, TEXT, TIMESTAMPTZ);
DROP FUNCTION IF EXISTS public.kayard_garage_request_create(UUID, UUID, TEXT, TEXT, TEXT, TEXT, UUID, TEXT, TEXT, TEXT);
DROP FUNCTION IF EXISTS public.kayard__garage_assignable(UUID, UUID, TEXT);
DROP FUNCTION IF EXISTS public.kayard__garage_event(UUID, TEXT, UUID, TEXT, JSONB);
DROP FUNCTION IF EXISTS public.kayard__garage_fail(TEXT, TEXT);
DROP TABLE IF EXISTS public.garage_job_cards, public.garage_estimate_items, public.garage_estimates;
NOTIFY pgrst, 'reload schema';
COMMIT;
