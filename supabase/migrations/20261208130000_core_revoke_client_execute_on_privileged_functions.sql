-- CORE PLATFORM (Stage E, revised): close client-callable privileged SECURITY DEFINER functions found by the RLS / RPC-grant audit.
--
-- FINDING: earlier migrations protect these functions with `REVOKE ALL ... FROM PUBLIC` + `GRANT EXECUTE ... TO service_role`. On Supabase
-- that is NOT sufficient: the platform's default privileges grant EXECUTE on every new function directly to `anon` and `authenticated`,
-- and REVOKE FROM PUBLIC does not remove those explicit grants. Measured on the disposable stack (which mirrors that default):
--   SET ROLE anon; SELECT kayad_create_dealer_listing_atomic(<any dealer uuid>, ...)  -> the function RAN (it only stopped at its own
--   subscription check). These functions take the actor / user id as an ARGUMENT and contain no caller check, so a client able to call
--   them over PostgREST /rpc could act as any user. The backend only ever calls them with the service role.
-- FIX: revoke EXECUTE from anon and authenticated on the privileged mutators below. RLS helper functions (is_admin, kayad_policy_*) are
--   deliberately NOT touched because policies evaluate them as the calling role. Trigger functions need no client grant either, but are
--   left alone (not callable as RPC: they return trigger).
-- HOSTED: parity is UNVERIFIED (hosted inspection needs authorization). This migration is safe to apply only after a reviewed plan.
-- Idempotent; functions that do not exist are skipped.
DO $$
DECLARE fn text; r record;
BEGIN
  FOREACH fn IN ARRAY ARRAY[
    'kayad_create_dealer_listing_atomic','kayad_dealer_mark_hold_refunded_atomic','kayad_auction_refund_to_wallet_atomic',
    'kayad_auction_request_refund_atomic','kayad_reaward_auction_outcome_atomic','kayad_wallet_request_withdrawal_atomic',
    'kayad_wallet_withdrawal_result_atomic','kayad_private_seller_assert_eligible','kayad_private_seller_gate','kayad_private_seller_gate_batch',
    'kayad_psap_apply_event','kayad_psap_create','kayad_psap_event','kayad_vcc_apply','kayad_record_auction_visit','kayad_record_auction_watch_peak',
    'kayad_offer_settlement_outcome','kayad_offer_settlement_payment_status','kayad_psap_partner_in_good_standing','kayad_psap_provider_ids'
  ] LOOP
    FOR r IN SELECT p.oid::regprocedure AS sig FROM pg_proc p JOIN pg_namespace n ON n.oid = p.pronamespace WHERE n.nspname = 'public' AND p.proname = fn LOOP
      EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC, anon, authenticated', r.sig);
      EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', r.sig);
    END LOOP;
  END LOOP;
END $$;
