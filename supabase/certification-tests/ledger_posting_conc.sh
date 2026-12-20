#!/bin/bash
# Concurrency/interruption tests for E1/E2 on disposable stagee_a. Prints PASS/FAIL lines.
Q="psql -h 127.0.0.1 -p 54329 -U postgres -d stagee_a -Atq"
SA1=$($Q -c "select id from users where email='sa1@t.test'"); SA2=$($Q -c "select id from users where email='sa2@t.test'")
LINES='[{"account":"1000","side":"D","amount_minor":700},{"account":"2000","side":"C","amount_minor":700}]'
LINESR='[{"account":"2000","side":"D","amount_minor":300},{"account":"1000","side":"C","amount_minor":300}]'
rep(){ echo "$1 | $2 | $3"; }
# C1 same idempotency key x8 in parallel
for i in $(seq 1 8); do $Q -c "select kayard_fin_post('c_same','C-REF-1','c-idem-0001','$LINES','PAYMENT_IN')" > /tmp/c1_$i.out 2>&1 & done; wait
n=$($Q -c "select count(*) from ledger_transactions where txn_type='c_same'"); errs=$(cat /tmp/c1_*.out | grep -ci error); idem=$(cat /tmp/c1_*.out | grep -c '"idempotent": true')
[ "$n" = 1 ] && [ "$errs" = 0 ] && [ "$idem" = 7 ] && rep E1-C1 PASS "1 txn, 7 idempotent replays, 0 errors" || rep E1-C1 FAIL "n=$n errs=$errs idem=$idem"
# C2 opposite-direction postings in parallel (20 each), distinct keys
for i in $(seq 1 20); do $Q -c "select kayard_fin_post('c_fwd','C-F-$i','c-fwd-$i-xx','$LINES','INTERNAL')" > /tmp/c2f_$i.out 2>&1 &
 $Q -c "select kayard_fin_post('c_rev','C-R-$i','c-rev-$i-xx','$LINESR','INTERNAL')" > /tmp/c2r_$i.out 2>&1 & done; wait
dl=$(cat /tmp/c2f_*.out /tmp/c2r_*.out | grep -ci deadlock); ok=$($Q -c "select count(*) from ledger_transactions where txn_type in ('c_fwd','c_rev') and status='posted'")
[ "$dl" = 0 ] && [ "$ok" = 40 ] && rep E1-C2 PASS "40 opposite-direction postings, 0 deadlocks" || rep E1-C2 FAIL "deadlocks=$dl posted=$ok"
bal=$($Q -c "select balance_minor from ledger_account_balances_v where code='2000'"); rep E1-C2b INFO "2000 balance after run=$bal"
# C3 concurrent same provider reference (3 different idem keys) -> exactly one posts
for i in 1 2 3; do $Q -c "select kayard_fin_post('c_prov','C-P-$i','c-prov-$i-xx','$LINES','PAYMENT_IN',null,'provider_callback',null,null,'mpesa','CONC-PR-1')" > /tmp/c3_$i.out 2>&1 & done; wait
n=$($Q -c "select count(*) from ledger_transactions where provider_reference='CONC-PR-1'"); [ "$n" = 1 ] && rep E1-C3 PASS "one posting for concurrent duplicate provider reference" || rep E1-C3 FAIL "n=$n"
# C4 interruption: terminate backend before commit
$Q -c "begin; select kayard_fin_post('c_int','C-INT-1','c-int-0001','$LINES','INTERNAL'); select pg_sleep(8); commit;" > /tmp/c4.out 2>&1 &
sleep 2; $Q -c "select pg_terminate_backend(pid) from pg_stat_activity where query like '%c_int%' and pid<>pg_backend_pid()" >/dev/null; wait
n=$($Q -c "select count(*) from ledger_transactions where txn_type='c_int'"); [ "$n" = 0 ] && rep E1-C4 PASS "backend killed mid-transaction: nothing persisted" || rep E1-C4 FAIL "n=$n"
# C5 retry after interruption with same key succeeds exactly once
$Q -c "select kayard_fin_post('c_int','C-INT-1','c-int-0001','$LINES','INTERNAL')" >/dev/null; $Q -c "select kayard_fin_post('c_int','C-INT-1','c-int-0001','$LINES','INTERNAL')" >/dev/null
n=$($Q -c "select count(*) from ledger_transactions where txn_type='c_int'"); [ "$n" = 1 ] && rep E1-C5 PASS "retry after interruption posted once" || rep E1-C5 FAIL "n=$n"
# E2 ordering A: money transaction takes the guard first; pause setter must wait, money completes
$Q -c "begin; select kayard_fin_assert_open('PAYMENT_IN'); select pg_sleep(4); select kayard_fin_post('o_a','OA-1','oa-idem-001','$LINES','PAYMENT_IN'); commit;" > /tmp/oa_money.out 2>&1 &
sleep 1; s=$(date +%s.%N); $Q -c "select kayard_fin_set_control('payments_paused',true,'$SA1','ordering A test')" > /tmp/oa_set.out 2>&1; e=$(date +%s.%N); wait
w=$(echo "$e - $s" | bc); okm=$($Q -c "select count(*) from ledger_transactions where txn_type='o_a' and status='posted'")
blocked=$($Q -c "select kayard_fin_post('o_a2','OA-2','oa-idem-002','$LINES','PAYMENT_IN')" 2>&1 | grep -c FIN_PAUSED)
{ [ "$okm" = 1 ] && [ "$blocked" = 1 ] && [ "$(echo "$w > 2" | bc)" = 1 ]; } && rep E2-C-A PASS "setter waited ${w}s for in-flight txn; in-flight completed; later txn blocked" || rep E2-C-A FAIL "okm=$okm blocked=$blocked wait=$w"
$Q -c "select kayard_fin_set_control('payments_paused',false,'$SA1','ordering A reset',  '$SA2')" >/dev/null
# E2 ordering B: pause setter first; money txn started during it must stop
$Q -c "begin; select kayard_fin_set_control('payments_paused',true,'$SA1','ordering B test'); select pg_sleep(4); commit;" > /tmp/ob_set.out 2>&1 &
sleep 1; $Q -c "select kayard_fin_post('o_b','OB-1','ob-idem-001','$LINES','PAYMENT_IN')" > /tmp/ob_money.out 2>&1; wait
okb=$($Q -c "select count(*) from ledger_transactions where txn_type='o_b'"); pb=$(grep -c FIN_PAUSED /tmp/ob_money.out)
{ [ "$okb" = 0 ] && [ "$pb" = 1 ]; } && rep E2-C-B PASS "money txn started during pause-setter lock was blocked, nothing posted" || rep E2-C-B FAIL "okb=$okb pb=$pb"
$Q -c "select kayard_fin_set_control('payments_paused',false,'$SA1','ordering B reset','$SA2')" >/dev/null
st=$($Q -c "select value from fin_control_state where key='payments_paused'"); [ "$st" = f ] && rep E2-C-R PASS "state restored (rollback of pause)" || rep E2-C-R FAIL "$st"
