-- Rollback: removes the grant table (no personal account can then auction, which is the pre-change behaviour).
DROP TABLE IF EXISTS public.personal_auction_grants;
