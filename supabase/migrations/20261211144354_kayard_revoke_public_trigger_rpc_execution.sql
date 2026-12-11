-- KAYARD production security reconciliation. Trigger functions remain callable by PostgreSQL triggers,
-- but are not exposed as direct SECURITY DEFINER RPC endpoints to anon/authenticated.
REVOKE ALL ON FUNCTION public.kayad_cars_assign_listing_number() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kayad_escrow_listing_sale_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kayad_offer_settlement_outcome() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kayad_offer_settlement_payment_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kayad_offer_settlement_payment_status() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kayad_settlement_listing_sale_guard() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.sync_dealer_profile_from_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kayad_transition_purchase_outcome_atomic(uuid,text,text,text,text,text,uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayad_transition_purchase_outcome_atomic(uuid,text,text,text,text,text,uuid) TO service_role;
