#!/bin/bash
# Independent database-level RLS audit on a DISPOSABLE database that already holds journey data (run coreJourney/coreOperations first).
# Uses the `authenticated` role with a claimed sub, exactly as a Supabase client would. Never run against hosted.
D=${JOURNEY_DB:-core_e}; P="psql -h 127.0.0.1 -p 54329 -U postgres -d $D -Atq"; fail=0
chk(){ if [ "$2" = "$3" ]; then echo "PASS | $1"; else echo "FAIL | $1 | expected=$3 got=$2"; fail=1; fi; }
$P -c "select id from users where role='dealer' and exists(select 1 from dealer_verifications v where v.\"user\"=users.id) and exists(select 1 from dealers d where d.\"user\"=users.id) order by (select verification_status='pending' from dealer_verifications v where v.\"user\"=users.id limit 1) desc, created_at limit 1" > /tmp/rls_u1
$P -c "select id from users where role='dealer' and id<>'$(cat /tmp/rls_u1)' and exists(select 1 from dealer_verifications v where v.\"user\"=users.id) limit 1" > /tmp/rls_u2
U1=$(cat /tmp/rls_u1); U2=$(cat /tmp/rls_u2)
as(){ $P -c "begin; select set_config('request.jwt.claim.sub','$1',true); set local role authenticated; $2; rollback;" 2>&1 | tail -1; }
chk "R1 dealer sees only their own verification row" "$(as $U1 "select count(*) from dealer_verifications")" 1
chk "R2 dealer cannot see another dealer's verification row" "$(as $U1 "select count(*) from dealer_verifications where \"user\"='$U2'")" 0
chk "R3 dealer sees only their own dealers row" "$(as $U1 "select count(*) from dealers")" 1
chk "R4 authenticated cannot read users" "$(as $U1 "select count(*) from users")" 0
chk "R5 authenticated cannot read user_auth (password hashes)" "$(as $U1 "select count(*) from user_auth")" 0
chk "R6 pending dealer cannot self-approve (write refused)" "$(as $U1 "update dealer_verifications set verification_status='approved' where \"user\"='$U1'" | grep -c 'permission denied')" 1
chk "R7 dealer cannot self-approve via dealers.approved (refused or 0 rows)" "$(as $U1 "with x as (update dealers set approved=true where \"user\"='$U1' returning 1) select count(*) from x" | grep -cE '^0$|permission denied')" 1
chk "R8 anon cannot read users" "$($P -c "begin; set local role anon; select count(*) from users; rollback;" 2>&1 | tail -1)" 0
chk "R9 authenticated cannot touch ownership transfers" "$(as $U1 "select count(*) from business_ownership_transfers" | grep -c 'permission denied')" 1
chk "R10 authenticated cannot execute ownership-transfer functions" "$(as $U1 "select kayard_ownership_transfer_complete(gen_random_uuid(), '$U1')" | grep -c 'permission denied')" 1
for f in "kayard_create_dealer_listing_atomic('$U1'::uuid,'{}'::jsonb,'k','h')" "kayard_wallet_request_withdrawal_atomic('$U1'::uuid,1,'254700000000','k')" "kayard_vcc_apply('$U1'::uuid,'garage','x','$U1'::uuid,'user','{}'::jsonb)"; do
  n=$(echo "$f" | cut -d'(' -f1)
  chk "R11 anon cannot execute $n" "$($P -c "begin; set local role anon; select $f; rollback;" 2>&1 | grep -c 'permission denied')" 1
  chk "R12 authenticated cannot execute $n" "$($P -c "begin; set local role authenticated; select $f; rollback;" 2>&1 | grep -c 'permission denied')" 1
done
exit $fail
