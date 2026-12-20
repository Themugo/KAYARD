#!/usr/bin/env bash
# Builds a STAND-IN dump (repository migrations up to the hosted ledger's last version, seeded with a few synthetic rows) and runs the snapshot rehearsal on it.
# This proves the rehearsal MECHANISM only. It is NOT a restored-hosted rehearsal: the real hosted schema differs (27 hosted-only functions, 35 differing bodies).
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; HERE="$ROOT/ci/db-journeys"; OUT="${KAYARD_CI_OUT:-$ROOT/ci/db-journeys/out}"; mkdir -p "$OUT"
export PGHOST=127.0.0.1 PGPORT="${PGPORT:-5432}" PGUSER="${PGUSER:-postgres}"
SRC=kayard_ci_standin; P="psql -X -q -v ON_ERROR_STOP=1"
$P -d postgres -c "drop database if exists $SRC" -c "create database $SRC" || exit 2
$P -d $SRC -f "$HERE/bootstrap.sql" >/dev/null 2>&1
for f in $(ls "$ROOT"/supabase/migrations/*.sql | sort); do b=$(basename "$f" .sql); [ "${b:0:14}" \> "20260922060457" ] && continue; $P -d $SRC -f "$f" >/dev/null 2>&1 || echo "stand-in: $b failed"; done
$P -d $SRC -c "insert into users (name,email,status,role,email_verified) values ('s1','s1@x.test','approved','user',true),('s2','s2@x.test','approved','dealer',true)" 2>/dev/null
pg_dump -Fc -d $SRC -f "$OUT/standin.dump" 2>/dev/null || exit 2
$P -d postgres -c "drop database if exists $SRC" >/dev/null
REHEARSAL_DUMP="$OUT/standin.dump" bash "$HERE/r17_snapshot_rehearsal.sh"; rc=$?
rm -f "$OUT/standin.dump"; exit $rc
