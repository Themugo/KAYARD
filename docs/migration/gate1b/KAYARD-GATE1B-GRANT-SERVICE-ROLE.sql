-- KAYARD Gate 1b — NOT APPLIED. READY FOR OWNER APPROVAL ONLY AFTER REVIEW.
-- Scope: the 7 backend-called functions that EXIST on hosted but are owner-only (service_role cannot EXECUTE).
-- Functions that DO NOT exist on hosted (kayad_owner_snapshot, kayad_claim_chat_outbox, and 50 others) are NOT fixed by grants and are excluded.
-- Preconditions: hosted function signatures unchanged (run KAYARD-GATE1B-VERIFY-READONLY.sql first).
BEGIN;
GRANT EXECUTE ON FUNCTION public.kayad_activate_dealer_subscription_atomic(uuid, uuid, text, text, numeric, text, integer, jsonb, integer, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_cancel_dealer_subscription_atomic(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_grant_dealer_subscription_atomic(uuid, text, integer, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_reactivate_dealer_subscription_atomic(uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_revoke_dealer_subscription_atomic(uuid, text) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_change_improvement_status_atomic(uuid, uuid, text, uuid, timestamp with time zone) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_vote_innovation_idea_atomic(uuid, uuid) TO service_role;
COMMIT;
-- RECOVERY (does not re-expose to clients): REVOKE EXECUTE ON FUNCTION <same 7 signatures> FROM service_role;
