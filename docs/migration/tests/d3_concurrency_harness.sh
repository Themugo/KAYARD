#!/bin/bash
# Stage D3 concurrency harness (disposable PostgreSQL only). Creates scratch DB from rehearsal_a, runs 3 parallel scenarios, drops it.
export PGHOST=127.0.0.1 PGPORT=54329 PGUSER=postgres
psql -X -At -d postgres -c "drop database if exists rehearsal_conc" -c "create database rehearsal_conc template rehearsal_a"
Q="psql -X -At -d rehearsal_conc"
$Q <<'SQL'
INSERT INTO users(id,name,email) VALUES ('00000000-0000-0000-0000-0000000000a1','T Admin','t_admin@example.invalid');
INSERT INTO inspection_providers(id,company_name,commission_rate) VALUES ('00000000-0000-0000-0000-0000000000d1','T Provider',15);
INSERT INTO inspection_bookings(id,booking_reference,provider_id,status,payment_status,base_price,total_price,paid_at) VALUES ('00000000-0000-0000-0000-0000000000e1','T-BK-1','00000000-0000-0000-0000-0000000000d1','booked','fully_paid',1000,1000,now());
SQL
for i in $(seq 1 20); do $Q -c "select kayad_post_ledger_entry_atomic('C1-REF',null,100,'KES','conc','d','d','{}','1000','4000')" >/dev/null 2>&1 & done; wait
echo "C1 entries=$($Q -c "select count(*) from ledger_entries where external_reference='C1-REF'")"
for i in $(seq 1 10); do $Q -c "select kayad_post_ledger_entry_atomic('C2-A$i',null,10,'KES','conc','d','d','{}','1000','4000')" >/dev/null 2>&1 & $Q -c "select kayad_post_ledger_entry_atomic('C2-B$i',null,10,'KES','conc','d','d','{}','4000','1000')" >/dev/null 2>&1 & done; wait
echo "C2 entries=$($Q -c "select count(*) from ledger_entries where external_reference like 'C2-%'") sum_balances=$($Q -c "select sum(balance) from ledger_accounts")"
for i in $(seq 1 10); do $Q -c "select kayad_process_inspection_refund_atomic('00000000-0000-0000-0000-0000000000e1',600,'c3','00000000-0000-0000-0000-0000000000a1')" >/dev/null 2>&1 & done; wait
echo "C3 refund_rows=$($Q -c "select count(*) from inspection_refunds")"
psql -X -At -d postgres -c "drop database rehearsal_conc"
