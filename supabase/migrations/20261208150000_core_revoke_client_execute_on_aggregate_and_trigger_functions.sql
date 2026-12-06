-- Stage E / core security audit, second pass. Remaining SECURITY DEFINER functions executable by anon/authenticated that are not RLS helpers:
--  * kayad_auction_engagement_counts / _insights: aggregate auction signals (registered bidders, bidder count, watcher peaks) readable by anyone
--    for any auction id. Only the Express backend calls them (service role).
--  * six trigger functions: never meant to be called as RPC.
-- RLS helpers (is_admin, kayad_policy_*) stay executable by authenticated: policies evaluate them as the caller.
-- Idempotent. ROLLBACK: GRANT EXECUTE ON FUNCTION <name>(<args>) TO anon, authenticated;
DO $$
DECLARE f record;
BEGIN
  FOR f IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace
           WHERE n.nspname='public' AND p.proname IN (
             'kayad_auction_engagement_counts','kayad_auction_engagement_insights',
             'kayad_auction_setups_private_seller_backstop','kayad_cars_assign_listing_number','kayad_cars_private_seller_backstop',
             'kayad_escrow_listing_sale_guard','kayad_offer_settlement_payment_guard','kayad_settlement_listing_sale_guard')
  LOOP
    EXECUTE format('REVOKE EXECUTE ON FUNCTION %s FROM PUBLIC, anon, authenticated', f.sig);
    EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', f.sig);
  END LOOP;
END $$;
