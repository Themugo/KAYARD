#!/bin/bash
# Build disposable hosted-shaped database stagee_b from rehearsal_a (local chain) + admin stub + Stage E migrations.
set -e
C="-h 127.0.0.1 -p 54329 -U postgres"
dropdb $C --if-exists stagee_b; createdb $C -T rehearsal_a stagee_b
psql $C -d stagee_b -v ON_ERROR_STOP=1 -q -f /home/claude/d3/admin_stub.sql 2>&1 | grep -v NOTICE || true
for f in /home/claude/e/mig/*.sql; do psql $C -d stagee_b -v ON_ERROR_STOP=1 -q -f $f 2>&1 | grep -v NOTICE || true; done
