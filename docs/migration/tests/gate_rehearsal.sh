#!/bin/bash
# Rehearse Gate 1 and Gate 1b on a scratch database whose ACLs are set to the verified HOSTED state. No production access.
export PGHOST=127.0.0.1 PGPORT=54329 PGUSER=postgres
psql -X -At -d postgres -c "drop database if exists rehearsal_gate" -c "create database rehearsal_gate template rehearsal_a" >/dev/null
Q="psql -X -At -v ON_ERROR_STOP=1 -d rehearsal_gate"
# 1. recreate hosted ACL state
$Q <<'SQL'
GRANT EXECUTE ON FUNCTION kayad_create_lead_atomic(uuid,uuid,uuid,text,text,numeric), kayad_transition_lead_atomic(uuid,text,uuid), kayad_transition_purchase_outcome_atomic(uuid,text,text,text,text,text,uuid), kayad_listing_manually_sold(uuid), refresh_inspection_provider_starting_price(uuid) TO PUBLIC, anon, authenticated;
REVOKE EXECUTE ON FUNCTION kayad_create_lead_atomic(uuid,uuid,uuid,text,text,numeric), kayad_transition_lead_atomic(uuid,text,uuid), kayad_transition_purchase_outcome_atomic(uuid,text,text,text,text,text,uuid) FROM service_role;
REVOKE EXECUTE ON FUNCTION kayad_activate_dealer_subscription_atomic(uuid,uuid,text,text,numeric,text,integer,jsonb,integer,text), kayad_cancel_dealer_subscription_atomic(uuid), kayad_grant_dealer_subscription_atomic(uuid,text,integer,text), kayad_reactivate_dealer_subscription_atomic(uuid), kayad_revoke_dealer_subscription_atomic(uuid,text), kayad_change_improvement_status_atomic(uuid,uuid,text,uuid,timestamptz), kayad_vote_innovation_idea_atomic(uuid,uuid) FROM service_role;
SQL
echo "BEFORE:"; $Q -c "select proname, has_function_privilege('anon',oid,'EXECUTE') anon, has_function_privilege('authenticated',oid,'EXECUTE') auth, has_function_privilege('service_role',oid,'EXECUTE') svc from pg_proc where proname in ('kayad_create_lead_atomic','kayad_transition_lead_atomic','kayad_transition_purchase_outcome_atomic','kayad_listing_manually_sold','kayad_vote_innovation_idea_atomic','kayad_grant_dealer_subscription_atomic') order by 1"
# 2. apply Gate 1 (targeted)
$Q <<'SQL'
BEGIN;
REVOKE ALL ON FUNCTION public.kayad_create_lead_atomic(uuid,uuid,uuid,text,text,numeric) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kayad_transition_lead_atomic(uuid,text,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kayad_transition_purchase_outcome_atomic(uuid,text,text,text,text,text,uuid) FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.kayad_listing_manually_sold(uuid) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.kayad_create_lead_atomic(uuid,uuid,uuid,text,text,numeric) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_transition_lead_atomic(uuid,text,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_transition_purchase_outcome_atomic(uuid,text,text,text,text,text,uuid) TO service_role;
GRANT EXECUTE ON FUNCTION public.kayad_listing_manually_sold(uuid) TO service_role;
COMMIT;
SQL
# 3. apply Gate 1b
$Q -f /mnt/user-data/outputs/migration/gate1b/KAYARD-GATE1B-GRANT-SERVICE-ROLE.sql >/dev/null
echo "AFTER:"; $Q -c "select proname, has_function_privilege('anon',oid,'EXECUTE') anon, has_function_privilege('authenticated',oid,'EXECUTE') auth, has_function_privilege('service_role',oid,'EXECUTE') svc from pg_proc where proname in ('kayad_create_lead_atomic','kayad_transition_lead_atomic','kayad_transition_purchase_outcome_atomic','kayad_listing_manually_sold','kayad_vote_innovation_idea_atomic','kayad_grant_dealer_subscription_atomic') order by 1"
echo "Idempotent re-run:"; $Q -f /mnt/user-data/outputs/migration/gate1b/KAYARD-GATE1B-GRANT-SERVICE-ROLE.sql >/dev/null && echo OK
echo "Functional check as service_role (lead create on missing rows should fail logically, not by permission):"
$Q -c "set role service_role; select kayad_vote_innovation_idea_atomic('00000000-0000-0000-0000-000000000001','00000000-0000-0000-0000-000000000002')" 2>&1 | head -2
echo "As anon:"; $Q -c "set role anon; select kayad_transition_lead_atomic('00000000-0000-0000-0000-000000000001','new','00000000-0000-0000-0000-000000000002')" 2>&1 | head -2
psql -X -At -d postgres -c "drop database rehearsal_gate" >/dev/null
