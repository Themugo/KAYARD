Q="psql -h 127.0.0.1 -p 54329 -U postgres -d stagee_b -Atq"
# state after e3_id_test: SA1 active, SA3 active, SA2 suspended. Two superadmins try to suspend each other at the same moment.
$Q -c "insert into admin_action_requests(id,capability,actor_id,target_type,target_id,status,approved_by) values ('c0000000-0000-0000-0000-000000000001','roles.manage','a0000000-0000-0000-0000-000000000001','user','a0000000-0000-0000-0000-000000000008','approved','a0000000-0000-0000-0000-000000000008'),('c0000000-0000-0000-0000-000000000002','roles.manage','a0000000-0000-0000-0000-000000000008','user','a0000000-0000-0000-0000-000000000001','approved','a0000000-0000-0000-0000-000000000001')" >/dev/null
$Q -c "select kayard_identity_set_status('a0000000-0000-0000-0000-000000000001','a0000000-0000-0000-0000-000000000008','suspended','mutual suspension race 1','c0000000-0000-0000-0000-000000000001')" > /tmp/id1.out 2>&1 &
$Q -c "select kayard_identity_set_status('a0000000-0000-0000-0000-000000000008','a0000000-0000-0000-0000-000000000001','suspended','mutual suspension race 2','c0000000-0000-0000-0000-000000000002')" > /tmp/id2.out 2>&1 &
wait
act=$($Q -c "select count(*) from users where role='superadmin' and status='approved' and not is_banned and email like 'i\_%'")
ok=$(cat /tmp/id1.out /tmp/id2.out | grep -c '"status": "suspended"')
[ "$act" = 1 ] && [ "$ok" = 1 ] && echo "E3-C1 | PASS | concurrent mutual superadmin suspension: exactly one succeeded, one active superadmin remains" || echo "E3-C1 | FAIL | active=$act succeeded=$ok $(cat /tmp/id1.out /tmp/id2.out | tr '\n' ' ' | cut -c1-200)"
