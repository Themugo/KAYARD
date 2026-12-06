
DECLARE v_personal boolean := false;
BEGIN
  IF EXISTS (SELECT 1 FROM public.cars c WHERE c.id = p_car_id AND c.sold_at IS NOT NULL) THEN RETURN true; END IF;
  -- The personal lifecycle table may not exist in every environment (older schemas): treat that as "not manually sold".
  IF to_regclass('public.personal_listing_lifecycle_events') IS NOT NULL THEN
    EXECUTE $q$SELECT EXISTS (SELECT 1 FROM public.personal_listing_lifecycle_events e
                  WHERE e.car_id = $1 AND e.action = 'seller_mark_sold'
                    AND e.created_at >= COALESCE((SELECT max(x.created_at) FROM public.personal_listing_lifecycle_events x
                                                   WHERE x.car_id = $1 AND x.action IN ('seller_publish','seller_hide')), '-infinity'::timestamptz))$q$
      INTO v_personal USING p_car_id;
  END IF;
  RETURN v_personal;
END; 