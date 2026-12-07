-- Rollback of the featured-campaign tables. REFUSES to run if any campaign or history row exists, because dropping them destroys
-- campaign history. If rows exist, export them first and delete deliberately.
DO $$ BEGIN
  IF to_regclass('public.featured_vehicle_campaigns') IS NOT NULL AND (SELECT count(*) FROM public.featured_vehicle_campaigns) > 0 THEN
    RAISE EXCEPTION 'ROLLBACK_REFUSED: featured_vehicle_campaigns has rows; export before dropping';
  END IF;
  IF to_regclass('public.featured_vehicle_campaign_history') IS NOT NULL AND (SELECT count(*) FROM public.featured_vehicle_campaign_history) > 0 THEN
    RAISE EXCEPTION 'ROLLBACK_REFUSED: featured_vehicle_campaign_history has rows; export before dropping';
  END IF;
END $$;
DROP TABLE IF EXISTS public.featured_vehicle_campaign_history;
DROP TABLE IF EXISTS public.featured_vehicle_campaigns;
