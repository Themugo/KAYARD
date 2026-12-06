#!/usr/bin/env bash
# Reset = drop and recreate rehearsal databases. Never touches any remote database.
for d in rehearsal_a rehearsal_b rehearsal_c rehearsal_d; do psql -h 127.0.0.1 -p 54329 -U postgres -X -c "DROP DATABASE IF EXISTS $d"; done
# Full wipe: pg_ctl -D /var/lib/kayard-migration-rehearsal/data stop; rm -rf /var/lib/kayard-migration-rehearsal
# Replay: ./run_replay.sh <db> <logdir>   (env: MIGDIR=<dir of .sql>, AUTO_RLS=1|0)
