-- Featured campaigns, step 2 of 3: APPLY. NEEDS OWNER AUTHORISATION. Run on HOSTED only after step 1 looks right and a backup exists.
-- Additive and idempotent: creates two tables, indexes, RLS, and one exclusion constraint. Changes no existing table or row.
-- This file is the two repository migrations, in order, unchanged:
--   supabase/migrations/20261106120000_featured_campaigns.sql
--   supabase/migrations/20261208160000_featured_campaign_no_overlap.sql
-- Rollback (refuses to run if any campaign exists): supabase/rollbacks/20261208160000_featured_campaign_no_overlap.down.sql then supabase/rollbacks/20261106120000_featured_campaigns.down.sql

-- ===== 20261106120000_featured_campaigns.sql =====
-- Homepage featured-vehicle campaigns (Super Admin). OWNER-RUN. Additive and idempotent; no existing table changes.
-- A campaign puts one listing in the homepage hero/carousel between starts_at and ends_at (absolute instants; the admin screen
-- enters and shows Africa/Nairobi time, UTC+3, no daylight saving). The public site reads only campaigns that are active now.
CREATE TABLE IF NOT EXISTS public.featured_vehicle_campaigns (
  id            uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  car_id        uuid NOT NULL REFERENCES public.cars(id) ON DELETE CASCADE,
  starts_at     timestamptz NOT NULL,
  ends_at       timestamptz NOT NULL,
  display_order integer NOT NULL DEFAULT 1 CHECK (display_order BETWEEN 1 AND 99),
  paused        boolean NOT NULL DEFAULT false,
  created_by    uuid,
  updated_by    uuid,
  created_at    timestamptz NOT NULL DEFAULT now(),
  updated_at    timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT featured_campaign_period CHECK (ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS idx_featured_campaigns_window ON public.featured_vehicle_campaigns (starts_at, ends_at) WHERE paused = false;
CREATE INDEX IF NOT EXISTS idx_featured_campaigns_car ON public.featured_vehicle_campaigns (car_id);

-- Append-only history: who did what, with the campaign as it was.
CREATE TABLE IF NOT EXISTS public.featured_vehicle_campaign_history (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  campaign_id uuid NOT NULL,                  -- no FK: history survives deleting a campaign
  action      text NOT NULL CHECK (action IN ('created','updated','paused','resumed','ended','deleted')),
  snapshot    jsonb NOT NULL,
  actor_id    uuid,
  at          timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_featured_campaign_history_at ON public.featured_vehicle_campaign_history (at DESC);

ALTER TABLE public.featured_vehicle_campaigns ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.featured_vehicle_campaign_history ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.featured_vehicle_campaigns FROM anon, authenticated;
REVOKE ALL ON public.featured_vehicle_campaign_history FROM anon, authenticated;
COMMENT ON TABLE public.featured_vehicle_campaigns IS 'Super Admin homepage featured-vehicle campaigns. Server reads with the service role.';

-- ===== 20261208160000_featured_campaign_no_overlap.sql =====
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

-- Make the new tables visible to the API immediately:
notify pgrst, 'reload schema';
