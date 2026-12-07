-- Rollback: removes only the overlap guarantee. Campaign rows are untouched. (btree_gist is left installed: other objects may rely on it.)
ALTER TABLE IF EXISTS public.featured_vehicle_campaigns DROP CONSTRAINT IF EXISTS featured_campaign_no_overlap;
