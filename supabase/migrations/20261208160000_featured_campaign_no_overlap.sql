-- Featured-vehicle campaigns: make "one vehicle, one running campaign at a time" a database guarantee.
-- The service checks for overlap before saving, but two admins saving at the same moment could both pass that check.
-- OWNER-RUN, forward-only. Safe to re-run. If existing rows already overlap, the constraint is skipped with a NOTICE and the
-- overlapping pairs are listed so an administrator can pause or end one of them first; then run this file again.
CREATE EXTENSION IF NOT EXISTS btree_gist;

DO $$
DECLARE clash integer;
BEGIN
  IF EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'featured_campaign_no_overlap') THEN
    RETURN;
  END IF;
  SELECT count(*) INTO clash
  FROM public.featured_vehicle_campaigns a
  JOIN public.featured_vehicle_campaigns b
    ON a.car_id = b.car_id AND a.id < b.id AND NOT a.paused AND NOT b.paused
   AND tstzrange(a.starts_at, a.ends_at) && tstzrange(b.starts_at, b.ends_at);
  IF clash > 0 THEN
    RAISE NOTICE 'featured_campaign_no_overlap skipped: % overlapping campaign pair(s) exist. Pause or end one of each pair, then re-run.', clash;
    RETURN;
  END IF;
  ALTER TABLE public.featured_vehicle_campaigns
    ADD CONSTRAINT featured_campaign_no_overlap
    EXCLUDE USING gist (car_id WITH =, tstzrange(starts_at, ends_at) WITH &&) WHERE (NOT paused);
END $$;
