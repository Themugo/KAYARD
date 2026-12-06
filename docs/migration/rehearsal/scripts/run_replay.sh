#!/usr/bin/env bash
# usage: run_replay.sh <dbname> <logdir>. Replays supabase/migrations in filename order on a fresh DB. Local disposable only.
DB=$1; LOG=$2; mkdir -p $LOG
P="psql -h 127.0.0.1 -p 54329 -U postgres -X -q"
$P -d postgres -c "DROP DATABASE IF EXISTS $DB" -c "CREATE DATABASE $DB ENCODING 'UTF8' TEMPLATE template0"
sed "s/CURRENT_DB_PLACEHOLDER/$DB/" rehearsal/00_supabase_shim.sql > /tmp/shim_$DB.sql
$P -d $DB -v ON_ERROR_STOP=1 -f /tmp/shim_$DB.sql > $LOG/shim.log 2>&1 || { echo SHIM_FAILED; exit 2; }
if [ "${AUTO_RLS:-1}" = "1" ]; then $P -d $DB -v ON_ERROR_STOP=1 -f rehearsal/01_platform_auto_rls.sql >> $LOG/shim.log 2>&1; else $P -d $DB -v ON_ERROR_STOP=1 -f rehearsal/01_platform_stub_only.sql >> $LOG/shim.log 2>&1; fi
echo "file,status,seconds" > $LOG/summary.csv
for f in $(ls ${MIGDIR:-migrations}/*.sql | sort); do
  b=$(basename $f); s=$(date +%s.%N)
  if $P -d $DB -v ON_ERROR_STOP=1 --single-transaction -f $f > $LOG/$b.log 2>&1; then st=OK; else st=FAILED; fi
  e=$(date +%s.%N); echo "$b,$st,$(echo "$e - $s" | bc)" >> $LOG/summary.csv
done
grep -c ",OK," $LOG/summary.csv | sed 's/^/ok=/'; grep -c ",FAILED," $LOG/summary.csv | sed 's/^/failed=/'
