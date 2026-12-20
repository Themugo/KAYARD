Q="psql -h 127.0.0.1 -p 54329 -U postgres -d stagee_a -Atq"
D=$($Q -c "select id from users where email='d2@t.test'")
$Q -c "insert into payments(id,user_id,amount,type,status) values ('00000000-0000-0000-0000-0000000000c1','$D',7000,'package_upgrade','success')" >/dev/null
for i in 1 2 3 4 5 6; do $Q -c "select kayard_activate_dealer_subscription_atomic('00000000-0000-0000-0000-0000000000c1','$D','pro','Pro',7000,'KES',30,'[]',30,'h')" > /tmp/sc$i.out 2>&1 & done; wait
subs=$($Q -c "select count(*) from dealer_subscriptions where payment_id='00000000-0000-0000-0000-0000000000c1'"); led=$($Q -c "select count(*) from ledger_transactions where reference='SUB-00000000-0000-0000-0000-0000000000c1'"); act=$($Q -c "select count(*) from dealer_subscriptions where dealer='$D' and status='active'"); err=$(cat /tmp/sc*.out | grep -ci error)
[ "$subs" = 1 ] && [ "$led" = 1 ] && [ "$act" = 1 ] && [ "$err" = 0 ] && echo "E4S-C1 | PASS | 6 concurrent activations of one payment: 1 subscription, 1 ledger txn, 1 active, 0 errors" || echo "E4S-C1 | FAIL | subs=$subs led=$led act=$act err=$err"
