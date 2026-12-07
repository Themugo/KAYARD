-- Rollback of Governance Slice 3. Existing draft rows stay 'draft' (non-public). After rollback the database no longer
-- enforces the publish rules; the application-level checks remain.
DROP TRIGGER IF EXISTS trg_gov_cars_publish_guard ON public.cars;
DROP FUNCTION IF EXISTS public.gov_publish_listing(uuid, uuid, uuid);
DROP FUNCTION IF EXISTS public.gov__cars_publish_guard();
DROP FUNCTION IF EXISTS public.gov__dealer_may_publish(uuid);
NOTIFY pgrst, 'reload schema';
