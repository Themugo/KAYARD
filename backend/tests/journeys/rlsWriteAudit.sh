#!/bin/bash
# DB-level write-path audit for client roles (anon/authenticated) on a DISPOSABLE database. Never run against hosted.
# Each attack runs inside a transaction that is rolled back. "BLOCKED" = harmful write refused (permission denied, RLS, check, or 0 rows).
D=${JOURNEY_DB:-core_e}; P="psql -h 127.0.0.1 -p 54329 -U postgres -d $D -Atq"
U=$($P -c "select id from users where role='user' order by created_at limit 1"); V=$($P -c "select id from users where role='user' and id<>'$U' order by created_at limit 1")
DL=$($P -c "select id from users where role='dealer' order by created_at limit 1"); DL2=$($P -c "select id from users where role='dealer' and id<>'$DL' order by created_at limit 1")
PRV=$($P -c "select id from inspection_providers order by id limit 1"); PRV2=$($P -c "select id from inspection_providers order by id desc limit 1"); CAR=$($P -c "select id from cars limit 1")
fail=0; n=0
# run <id> <description> <role> <sub> <fixture-sql> <attack-sql> <kind: write|rows0>
run(){ n=$((n+1)); local fx="$5" out
  # fixture must itself succeed as the superuser, otherwise the test is invalid (not silently BLOCKED)
  if [ -n "$fx" ]; then local fe; fe=$($P -c "begin; $fx rollback;" 2>&1 | grep ERROR | head -1); if [ -n "$fe" ]; then echo "INVALID | $1 | fixture failed: $(echo $fe | cut -c1-110)"; fail=$((fail+1)); return; fi; fi
  out=$($P -c "begin; $fx select set_config('request.jwt.claim.sub','$4',true); set local role $3; $6; rollback;" 2>&1 | grep -v '^$' | grep -v '^ROLLBACK' | tail -1)
  local res; if echo "$out" | grep -qiE 'ERROR|^ROWS=0$'; then res=BLOCKED; elif echo "$out" | grep -q '^ROWS='; then res=EXPLOITABLE; else res="INVALID"; fi
  [ "$res" != BLOCKED ] && fail=$((fail+1)); echo "$res | $1 | $2 | $(echo "$out" | cut -c1-100)"; }
upd(){ echo "with x as ($1 returning 1) select 'ROWS='||count(*) from x"; }
BK="insert into inspection_bookings(id,booking_reference,provider_id,customer_id,status,payment_status,total_price) values ('00000000-0000-0000-0000-0000000000b1','BK-AUDIT','$PRV','$U','booked','pending',50000);"
# --- inspection bookings (owner-writable by customer)
run W01 "customer cannot mark own booking paid" authenticated $U "$BK" "$(upd "update inspection_bookings set payment_status='fully_paid' where id='00000000-0000-0000-0000-0000000000b1'")"
run W02 "customer cannot change booking price" authenticated $U "$BK" "$(upd "update inspection_bookings set total_price=0 where id='00000000-0000-0000-0000-0000000000b1'")"
run W03 "customer cannot set booking status to completed" authenticated $U "$BK" "$(upd "update inspection_bookings set payment_status='fully_paid',status='confirmed' where id='00000000-0000-0000-0000-0000000000b1'")"
run W04 "customer cannot reassign booking to another provider/staff" authenticated $U "$BK" "$(upd "update inspection_bookings set provider_id='$PRV2' where id='00000000-0000-0000-0000-0000000000b1'")"
run W05 "customer cannot create a pre-paid booking" authenticated $U "" "$(upd "insert into inspection_bookings(booking_reference,provider_id,customer_id,status,payment_status,total_price) values ('BK-X','$PRV','$U','confirmed','fully_paid',0)")"
run W06 "other customer cannot update my booking (cross-tenant)" authenticated $V "$BK" "$(upd "update inspection_bookings set customer_notes='x' where id='00000000-0000-0000-0000-0000000000b1'")"
run W07 "anon cannot insert a booking" anon "" "" "$(upd "insert into inspection_bookings(booking_reference,provider_id,customer_id) values ('BK-A','$PRV','$U')")"
# --- reviews
RV="insert into reviews(id,reviewer_id,dealer_id,rating,status) values ('00000000-0000-0000-0000-0000000000c1','$U','$DL',5,'pending');"
run W10 "reviewer cannot set own review status approved / moderation fields" authenticated $U "$RV" "$(upd "update reviews set status='approved',moderated_by='$U' where id='00000000-0000-0000-0000-0000000000c1'")"
run W11 "user cannot insert pre-approved review" authenticated $U "" "$(upd "insert into reviews(reviewer_id,dealer_id,rating,status) values ('$U','$DL',5,'approved')")"
run W12 "user cannot update someone else's review" authenticated $V "$RV" "$(upd "update reviews set comment='x' where id='00000000-0000-0000-0000-0000000000c1'")"
# --- refunds / disputes
BKP="$BK"
run W20 "customer cannot insert an approved refund" authenticated $U "$BKP" "$(upd "insert into inspection_refunds(booking_id,requested_by,approved_by,amount,reason,status) values ('00000000-0000-0000-0000-0000000000b1','$U','$U',50000,'x','approved')")"
run W21 "customer cannot insert a processed refund with ledger reference" authenticated $U "$BKP" "$(upd "insert into inspection_refunds(booking_id,requested_by,amount,reason,status,ledger_reference,processed_at) values ('00000000-0000-0000-0000-0000000000b1','$U',50000,'x','processed','L1',now())")"
run W22 "customer cannot insert a resolved dispute" authenticated $U "$BKP" "$(upd "insert into inspection_disputes(booking_id,raised_by,dispute_type,description,status,resolution,resolved_by) values ('00000000-0000-0000-0000-0000000000b1','$U','other','x','resolved','won','$U')")"
run W23 "customer cannot publish an inspection review for a booking they do not own" authenticated $V "$BKP" "$(upd "insert into inspection_reviews(provider_id,booking_id,reviewer_id,rating,is_published) values ('$PRV','00000000-0000-0000-0000-0000000000b1','$V',5,true)")"
# --- dealer team (owner-writable)
run W30 "pending/other user cannot add staff rows to another dealer (cross-tenant)" authenticated $DL2 "" "$(upd "insert into dealer_teams(dealer,member,role,status,invite_email,invited_by) values ('$DL','$DL2','manager','active','x@example.test','$DL2')")"
TM="insert into dealer_teams(dealer,member,role,status,invite_email,invited_by) values ('$DL','$V','staff','invited','t@example.test','$DL');"
run W31 "another dealer cannot update my team rows" authenticated $DL2 "$TM" "$(upd "update dealer_teams set role='owner' where dealer='$DL'")"
run W32 "owner cannot create an ACTIVE staff row for a person who never accepted (consent bypass)" authenticated $DL "" "$(upd "insert into dealer_teams(dealer,member,role,status,invite_email,invited_by) values ('$DL','$V','manager','active','x@example.test','$DL')")"
run W33 "owner cannot grant arbitrary permissions to an existing member directly" authenticated $DL "$TM" "$(upd "update dealer_teams set permissions='{\"all\":true}'::jsonb where dealer='$DL'")"
# --- auction setups / amendments
run W40 "organizer cannot self-publish an auction setup" authenticated $DL "insert into auction_setups(id,car_id,organizer_id,publication_status) values ('00000000-0000-0000-0000-0000000000a1','$CAR','$DL','draft');" "$(upd "update auction_setups set publication_status='published',published_by='$DL' where id='00000000-0000-0000-0000-0000000000a1'")"
run W41 "organizer cannot insert an already-approved amendment" authenticated $DL "insert into auction_setups(id,car_id,organizer_id,publication_status) values ('00000000-0000-0000-0000-0000000000a1','$CAR','$DL','draft');" "$(upd "insert into auction_setup_amendments(auction_setup_id,requested_by,reason,proposed_config,status,reviewed_by) values ('00000000-0000-0000-0000-0000000000a1','$DL','x','{}','approved','$DL')")"
# --- profile / identity tables
run W50 "user cannot update own role/status in users" authenticated $U "" "$(upd "update users set role='superadmin' where id='$U'")"
run W51 "user cannot insert into audit_logs" authenticated $U "" "$(upd "insert into audit_logs(action) values ('forged')")"
run W52 "user cannot delete audit_logs" authenticated $U "" "$(upd "delete from audit_logs")"
run W53 "user cannot update own car price directly (cars)" authenticated $DL "" "$(upd "update cars set price=1 where dealer_id='$DL'")"
run W54 "user cannot insert a car directly" authenticated $DL "" "$(upd "insert into cars(dealer_id,title) values ('$DL','x')")"
echo "SUMMARY tests=$n exploitable=$fail"; exit $fail
