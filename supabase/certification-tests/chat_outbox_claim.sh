# Extended chat-outbox tests on disposable e_chat (clone of full local chain). Fixtures bypass FKs (session_replication_role=replica).
Q="psql -h 127.0.0.1 -p 54329 -U postgres -d e_chat -Atq"
$Q -c "set session_replication_role=replica; delete from chat_message_outbox; insert into chat_message_outbox(event_id,chat_id,sender_id,status,attempts,next_attempt_at) select gen_random_uuid(),gen_random_uuid(),gen_random_uuid(),'pending',0,now()-interval '1 minute' from generate_series(1,40)" >/dev/null
for i in 1 2 3 4 5 6; do $Q -c "select event_id from kayard_claim_chat_outbox(10,60,0)" > /tmp/w$i.out 2>&1 & done; wait
tot=$(cat /tmp/w*.out | grep -c .); uniq=$(cat /tmp/w*.out | sort -u | grep -c .); proc=$($Q -c "select count(*) from chat_message_outbox where status='processing'")
[ "$tot" = "$uniq" ] && [ "$tot" = 40 ] && [ "$proc" = 40 ] && echo "E5-C1 | PASS | 6 concurrent workers claimed 40 events with zero overlap (SKIP LOCKED)" || echo "E5-C1 | FAIL | claimed=$tot unique=$uniq processing=$proc"
# worker crash: claimed but never finished; lease expires -> reclaimed by another worker, attempts incremented
$Q -c "update chat_message_outbox set locked_until=now()-interval '1 second'" >/dev/null
n=$($Q -c "select count(*) from kayard_claim_chat_outbox(100,60,0)"); mx=$($Q -c "select min(attempts)||'-'||max(attempts) from chat_message_outbox")
[ "$n" = 40 ] && [ "$mx" = "2-2" ] && echo "E5-C2 | PASS | crashed-worker leases expired; all 40 reclaimed, attempts=2" || echo "E5-C2 | FAIL | reclaimed=$n attempts=$mx"
# duplicate acknowledgement + late failure after done
E=$($Q -c "select event_id from chat_message_outbox limit 1")
$Q -c "select kayard_finish_chat_outbox('$E',true,null)" >/dev/null; $Q -c "select kayard_finish_chat_outbox('$E',true,null)" >/dev/null; $Q -c "select kayard_finish_chat_outbox('$E',false,'late failure')" >/dev/null
st=$($Q -c "select status from chat_message_outbox where event_id='$E'"); [ "$st" = done ] && echo "E5-C3 | PASS | duplicate ack and late failure leave event done (terminal)" || echo "E5-C3 | FAIL | $st"
# delayed delivery: min-age respected; not-before honoured
$Q -c "update chat_message_outbox set status='pending', locked_until=null, next_attempt_at=now()+interval '1 hour' where status='processing'" >/dev/null
n=$($Q -c "select count(*) from kayard_claim_chat_outbox(100,60,0)"); [ "$n" = 0 ] && echo "E5-C4 | PASS | events scheduled in the future are not claimed (backoff/delay honoured)" || echo "E5-C4 | FAIL | $n"
# retry exhaustion under repeated failure -> dead and never reclaimed
$Q -c "update chat_message_outbox set status='pending', attempts=0, next_attempt_at=now()-interval '1 second', locked_until=null where status<>'done'" >/dev/null
for r in $(seq 1 9); do $Q -c "update chat_message_outbox set next_attempt_at=now()-interval '1 second' where status='pending'; select kayard_finish_chat_outbox(event_id,false,'provider down') from kayard_claim_chat_outbox(100,5,0)" >/dev/null; done
dead=$($Q -c "select count(*) from chat_message_outbox where status='dead'"); re=$($Q -c "select count(*) from kayard_claim_chat_outbox(100,60,0)")
[ "$dead" = 39 ] && [ "$re" = 0 ] && echo "E5-C5 | PASS | retry exhaustion: 39 events dead after repeated failure, never reclaimed (1 done untouched)" || echo "E5-C5 | FAIL | dead=$dead reclaimed=$re"
