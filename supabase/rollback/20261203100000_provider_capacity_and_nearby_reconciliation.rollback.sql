-- Rollback of 20261203100000 (never auto-applied). Data is untouched by the forward migration, so nothing is lost.
-- kayard_find_nearby_inspection_providers is restored to the EXACT definition captured read-only from the hosted database on 2026-11-30
-- (hosted ledger 20260922060457). On a database where the function did not exist before (repository-built / disposable), the original
-- state was "absent": run the optional DROP at the end after confirming nothing depends on it.
BEGIN;
CREATE OR REPLACE FUNCTION public.kayard_find_nearby_inspection_providers(p_lat numeric, p_lon numeric, p_service_type text DEFAULT NULL::text, p_radius_km numeric DEFAULT 50)
 RETURNS jsonb
 LANGUAGE sql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
select coalesce(jsonb_agg(x order by x.distance_km), '[]'::jsonb)
from (
 select p.id,p.company_name,p.trading_name,p.business_type,p.verification_status,p.average_rating,p.reviews_count,
        p.starting_price,p.mobile_inspection_fee,p.offers_mobile,p.has_workshop,p.service_radius_km,
        p.town,p.county,p.latitude,p.longitude,
        round((6371 * acos(least(1,greatest(-1,
          cos(radians(p_lat))*cos(radians(p.latitude))*cos(radians(p.longitude)-radians(p_lon))
          +sin(radians(p_lat))*sin(radians(p.latitude))
        ))))::numeric,2) distance_km
 from public.inspection_providers p
 where p.verification_status='verified'
   and p.lifecycle_stage in ('VERIFIED','ACTIVE')
   and p.status not in ('rejected','suspended','inactive')
   and p.latitude is not null and p.longitude is not null
   and 6371 * acos(least(1,greatest(-1,
          cos(radians(p_lat))*cos(radians(p.latitude))*cos(radians(p.longitude)-radians(p_lon))
          +sin(radians(p_lat))*sin(radians(p.latitude))
        ))) <= least(coalesce(p_radius_km,50),coalesce(p.service_radius_km,50))
   and (p_service_type is null or p_service_type = any(select jsonb_array_elements_text(coalesce(p.inspection_types,'[]'::jsonb))))
) x;
$function$;
CREATE OR REPLACE FUNCTION public.kayard_garage_request_create(p_user UUID, p_provider UUID, p_category TEXT, p_title TEXT, p_description TEXT,
  p_symptoms TEXT, p_car UUID, p_vehicle_description TEXT, p_idem TEXT, p_location TEXT) RETURNS JSONB
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE prov inspection_providers; u RECORD; ex service_jobs; j service_jobs; rr UUID; BEGIN
  SELECT id, status, is_banned INTO u FROM users WHERE id = p_user;
  IF NOT FOUND OR u.status <> 'approved' OR COALESCE(u.is_banned, false) THEN PERFORM kayard__garage_fail('GARAGE_FORBIDDEN', 'your account cannot make service requests'); END IF;
  SELECT * INTO prov FROM inspection_providers WHERE id = p_provider;
  IF NOT FOUND OR prov.business_type IS DISTINCT FROM 'garage_business' OR prov.lifecycle_stage <> 'ACTIVE' OR prov.verification_status <> 'verified' THEN
    PERFORM kayard__garage_fail('GARAGE_NOT_FOUND', 'this garage is not available');
  END IF;
  IF prov.user_id = p_user OR EXISTS (SELECT 1 FROM inspection_staff s WHERE s.provider_id = p_provider AND s.user_id = p_user AND s.affiliation_status = 'confirmed' AND s.is_active) THEN
    PERFORM kayard__garage_fail('GARAGE_FORBIDDEN', 'you cannot request a service from a business you own or work for');
  END IF;
  IF p_category IS NULL OR p_category = 'pre_purchase_inspection' OR NOT EXISTS (
       SELECT 1 FROM provider_service_capabilities c WHERE c.provider_id = p_provider AND c.category_code = p_category AND c.status = 'verified') THEN
    PERFORM kayard__garage_fail('GARAGE_CATEGORY_UNAVAILABLE', 'this garage has not been verified for that service');
  END IF;
  IF char_length(btrim(coalesce(p_title, ''))) < 3 OR char_length(btrim(coalesce(p_description, ''))) < 5 THEN PERFORM kayard__garage_fail('GARAGE_INVALID', 'describe the service you need'); END IF;
  IF p_car IS NOT NULL AND NOT EXISTS (SELECT 1 FROM cars WHERE id = p_car AND dealer_id = p_user) THEN PERFORM kayard__garage_fail('GARAGE_INVALID', 'that vehicle is not on your account'); END IF;
  IF p_category = 'roadside_recovery' AND char_length(btrim(coalesce(p_location, ''))) < 3 THEN PERFORM kayard__garage_fail('GARAGE_INVALID', 'a recovery request needs your location'); END IF;
  IF char_length(coalesce(p_idem, '')) < 8 THEN PERFORM kayard__garage_fail('GARAGE_INVALID', 'an idempotency key is required'); END IF;
  SELECT * INTO ex FROM service_jobs WHERE provider_id = p_provider AND idempotency_key = p_idem;
  IF FOUND THEN
    IF ex.requester_id <> p_user THEN PERFORM kayard__garage_fail('GARAGE_CONFLICT', 'idempotency key already used'); END IF;
    RETURN to_jsonb(ex) || jsonb_build_object('replayed', true);
  END IF;
  IF p_category = 'roadside_recovery' THEN
    INSERT INTO roadside_service_requests (requester_id, car_id, service_type, status, location) VALUES (p_user, p_car, 'roadside_recovery', 'requested', left(p_location, 500)) RETURNING id INTO rr;
  END IF;
  INSERT INTO service_jobs (provider_id, requester_id, car_id, roadside_request_id, status, idempotency_key, category_code, title, description, symptoms, vehicle_description)
  VALUES (p_provider, p_user, p_car, rr, 'requested', p_idem, p_category, left(btrim(p_title), 200), left(btrim(p_description), 4000), left(nullif(btrim(coalesce(p_symptoms, '')), ''), 2000), left(nullif(btrim(coalesce(p_vehicle_description, '')), ''), 300))
  RETURNING * INTO j;
  PERFORM kayard__garage_event(j.id, 'request_created', p_user, 'customer', jsonb_build_object('category', p_category));
  RETURN to_jsonb(j) || jsonb_build_object('replayed', false);
END $$;
DROP TRIGGER IF EXISTS trg_inspection_bookings_assignee_guard ON inspection_bookings;
DROP TRIGGER IF EXISTS trg_garage_job_cards_assignee_guard ON garage_job_cards;
DROP FUNCTION IF EXISTS public.kayard_booking_assignee_guard();
DROP FUNCTION IF EXISTS public.kayard_garage_assignee_guard();
DROP FUNCTION IF EXISTS public.kayard_assignments_needing_attention();
DROP FUNCTION IF EXISTS public.kayard_provider_capacities(UUID[]);
DROP FUNCTION IF EXISTS public.kayard_provider_capacity(UUID);
NOTIFY pgrst, 'reload schema';
COMMIT;
-- Optional, ONLY on a database where the function never existed before R17 (e.g. repository-built):
--   DROP FUNCTION IF EXISTS public.kayard_find_nearby_inspection_providers(NUMERIC, NUMERIC, TEXT, NUMERIC);
