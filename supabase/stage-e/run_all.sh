#!/bin/bash
# Stage E disposable certification runner. Requires a disposable PostgreSQL (default 127.0.0.1:54329) with template DB rehearsal_a (full local chain).
# NEVER point at a hosted database. Prints a summary; exit code 1 if any FAIL.
D=${E_DIR:-/home/claude/e}; C="-h 127.0.0.1 -p 54329 -U postgres"; fail=0
build(){ dropdb $C --if-exists $1; createdb $C -T rehearsal_a $1; [ "$2" = stub ] && psql $C -d $1 -v ON_ERROR_STOP=1 -q -f /home/claude/d3/admin_stub.sql 2>&1 | grep -v NOTICE; for f in $D/mig/*.sql; do psql $C -d $1 -v ON_ERROR_STOP=1 -q -f $f 2>&1 | grep -v NOTICE; done; }
build stagee_a plain; build stagee_b stub
echo "== migration re-application (idempotency) =="; for db in stagee_a stagee_b; do for f in $D/mig/*.sql; do psql $C -d $db -v ON_ERROR_STOP=1 -q -f $f 2>&1 | grep -v NOTICE; done; done; echo "re-applied twice without error"
psql $C -d stagee_a -Atc "select 'duplicate account codes: '||count(*) from (select code from ledger_accounts group by 1 having count(*)>1) x"
run(){ out=$D/tests/$2; psql $C -d $1 -q -f $D/tests/$3 2>&1 | cut -c1-240 > $out; p=$(grep -c "| PASS" $out); f=$(grep -c "| FAIL" $out); e=$(grep -c "ERROR" $out); echo "$4: PASS=$p FAIL=$f psql_errors=$e"; [ "$f" != 0 ] && fail=1; }
run stagee_a e12_results.txt e12_test.sql "E1/E2 ledger+controls (stagee_a)"
bash $D/tests/e12_conc.sh | tee $D/tests/e12_conc_results.txt | grep -c PASS | sed 's/^/E1\/E2 concurrency PASS lines: /'
run stagee_a e4_sub_results.txt e4_sub_test.sql "E4 subscription activation (stagee_a)"
bash $D/tests/e4_sub_conc.sh | tee $D/tests/e4_sub_conc_results.txt
run stagee_b e4_sj_results.txt e4_sj_test.sql "E4 service-job refunds + legacy flag (stagee_b)"
build stagee_b stub >/dev/null 2>&1
run stagee_b e4_rd_results.txt e4_rd_test.sql "E4 report downloads (stagee_b, stub tables)"
build stagee_b stub >/dev/null 2>&1
run stagee_b e3_id_results.txt e3_id_test.sql "E3 identity status workflow (stagee_b)"
bash $D/tests/e3_id_conc.sh | tee $D/tests/e3_id_conc_results.txt
exit $fail
