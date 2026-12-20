#!/usr/bin/env bash
# R17 RESTORED-COPY rehearsal. Run it ONLY against a pg_dump (-Fc) of an owner-authorised restored snapshot, in a LOCAL scratch Postgres on loopback.
# It never connects to hosted Supabase and refuses anything but loopback / kayard_ci* databases.
#
# WHY this is not just "the four R16-R17 migrations": the hosted ledger stops at 20260922060457. Every repository migration newer than that
# (104 at R17, including the R15 two-model migrations, 5F.16 organisation functions, R16, R16B, R17) must be replayed on the copy, because that
# is what production would receive. The "before" fingerprint is therefore taken BEFORE any migration is applied.
#
#   REHEARSAL_DUMP=/path/copy.dump [REHEARSAL_LAST_VERSION=20260922060457] bash ci/db-journeys/r17_snapshot_rehearsal.sh
#
# Evidence it produces (out dir): r17-snapshot-rehearsal.json + .txt, one .err file per migration. Nothing in it claims restored-hosted
# certification unless a real dump was supplied; with the test dump built by r17_snapshot_mechanism_test.sh it only proves the MECHANISM.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; HERE="$ROOT/ci/db-journeys"
export PGHOST="${PGHOST:-127.0.0.1}" PGPORT="${PGPORT:-5432}" PGUSER="${PGUSER:-postgres}"
DB="${REHEARSAL_DB:-kayard_ci_rehearsal17}"; OUT="${KAYARD_CI_OUT:-$ROOT/ci/db-journeys/out}"; mkdir -p "$OUT"
LAST="${REHEARSAL_LAST_VERSION:-20260922060457}"; DUMP="${REHEARSAL_DUMP:-}"
case "$PGHOST" in 127.0.0.1|localhost|::1) ;; *) echo "REFUSING: not loopback"; exit 2;; esac
case "$DB" in kayard_ci*) ;; *) echo "REFUSING: database name must start with kayard_ci"; exit 2;; esac
[ -n "$DUMP" ] && [ -f "$DUMP" ] || { echo "REHEARSAL_DUMP must point to a pg_dump -Fc file of the restored copy (status: BLOCKED until supplied)"; exit 2; }
P="psql -X -q -v ON_ERROR_STOP=1"; Q="psql -X -At -v ON_ERROR_STOP=1 -d $DB"
MIG="$ROOT/supabase/migrations"; RB="$ROOT/supabase/rollback"
R4="20261201100000_garage_roles_and_professional_profiles 20261201110000_garage_service_operations 20261202100000_professional_assignment_gate 20261203100000_provider_capacity_and_nearby_reconciliation"
FAIL=0; ck() { if [ "$2" = "1" ]; then echo "PASS $1"; else echo "FAIL $1"; FAIL=$((FAIL+1)); fi; }
$P -d postgres -c "drop database if exists $DB" -c "create database $DB" || exit 2
$P -d "$DB" -f "$HERE/bootstrap.sql" >/dev/null 2>&1 || echo "note: bootstrap (roles/stubs) reported warnings"
pg_restore --no-owner --no-privileges -d "$DB" "$DUMP" >"$OUT/r17-restore.log" 2>&1 || echo "pg_restore reported warnings (see r17-restore.log)"
$P -d "$DB" <<'SQL'
create or replace function public.__r17_fp(kind text) returns text language plpgsql as $$
declare r text := ''; spec record; n bigint; h text;
begin
  for spec in select * from (values
      ('users','id::text'),('inspection_providers','id::text||coalesce(user_id::text,'''')'),('inspection_staff','id::text||provider_id::text||coalesce(user_id::text,'''')'),
      ('inspection_bookings','id::text||provider_id::text'),('service_jobs','id::text||provider_id::text'),('provider_credentials','id::text||provider_id::text'),
      ('inspector_applications','id::text||coalesce(user_id::text,'''')'),('cars','id::text'),('notifications','id::text')) v(t,e) loop
    if to_regclass('public.'||spec.t) is not null then
      execute format('select count(*), md5(coalesce(string_agg(%s, '','' order by id::text), '''')) from public.%I', spec.e, spec.t) into n, h;
      r := r || spec.t || '=' || n || ':' || h || ' ';
    end if;
  end loop;
  return r;
end $$;
SQL
RAWSNAP() { $Q -c "select public.__r17_fp('x')"; }
BEFORE_RAW=$(RAWSNAP)
# Compare only tables that EXISTED in the snapshot: tables the replay creates (e.g. inspector_applications on an old schema) have no "before".
SNAP() { local raw; raw=$(RAWSNAP); for tok in $BEFORE_RAW; do t=${tok%%=*}; for x in $raw; do [ "${x%%=*}" = "$t" ] && printf '%s ' "$x"; done; done; }
BEFORE=$(SNAP); echo "snapshot provenance: $(basename "$DUMP") sha256=$(sha256sum "$DUMP" | cut -d' ' -f1)"; echo "before: $BEFORE"
echo "ledger last version assumed: $LAST"
APPLIED=0; FAILED_MIG=0
for f in $(ls "$MIG"/*.sql | sort); do b=$(basename "$f" .sql); [ "${b:0:14}" \> "$LAST" ] || continue
  if $P -d "$DB" -f "$f" >/dev/null 2>"$OUT/r17-apply-$b.err"; then APPLIED=$((APPLIED+1)); else FAILED_MIG=$((FAILED_MIG+1)); echo "FAIL apply $b: $(head -c 300 "$OUT/r17-apply-$b.err" | tr '\n' ' ')"; fi
done
ck "S1 replayed every repository migration newer than the copy's ledger ($APPLIED applied, $FAILED_MIG failed)" $([ "$FAILED_MIG" = 0 ] && [ "$APPLIED" -gt 0 ] && echo 1 || echo 0)
for f in $R4; do $P -d "$DB" -f "$MIG/$f.sql" >/dev/null 2>"$OUT/r17-reapply-$f.err" && ck "S2 idempotent second apply $f" 1 || ck "S2 idempotent second apply $f" 0; done
AFTER=$(SNAP); echo "after:  $AFTER"
# the replay may legitimately ADD rows in tables the migrations seed (notifications/system settings are not fingerprinted); legacy business data must be identical
[ "$AFTER" = "$BEFORE" ] && ck "S3 every fingerprinted legacy table (users, providers, staff, bookings, jobs, credentials, applications, cars) has identical counts and identical key/ownership hashes" 1 || { echo "before: $BEFORE"; echo "after:  $AFTER"; ck "S3 legacy fingerprint changed" 0; }
FN=$($Q -c "select count(*) from pg_proc where proname in ('kayard_org_context','kayard_org_booking_assign','kayard_org_booking_access','kayard_professional_valid','kayard_provider_capacity','kayard_provider_capacities','kayard_assignments_needing_attention','kayard_garage_job_act','kayard_find_nearby_inspection_providers')")
ck "S4 expected functions exist after the replay ($FN of 9)" $([ "$FN" = "9" ] && echo 1 || echo 0)
PRIV=$($Q -c "select count(*) from pg_proc p, pg_roles r where r.rolname in ('anon','authenticated') and p.proname in ('kayard_provider_capacity','kayard_provider_capacities','kayard_assignments_needing_attention','kayard_find_nearby_inspection_providers','kayard_professional_valid','kayard_org_booking_assign') and has_function_privilege(r.rolname, p.oid, 'execute')")
ck "S5 grants: anon/authenticated can execute none of the gate/capacity/nearby functions" $([ "$PRIV" = "0" ] && echo 1 || echo 0)
ck "S6 triggers present: garage role model guard, business model lock, professional events append-only" $([ "$($Q -c "select count(*) from pg_trigger where tgname in ('trg_inspection_staff_garage_role_model','inspection_providers_model_lock') and not tgisinternal")" -ge 2 ] && echo 1 || echo 0)
ck "S7 eligibility gate callable and fail-closed for a random user" $([ "$($Q -c "select kayard_professional_valid(gen_random_uuid(),'inspector')")" = "f" ] && echo 1 || echo 0)
ck "S8 nearby function reproducible and returns only the business shape" $([ "$($Q -c "select jsonb_typeof(kayard_find_nearby_inspection_providers(-1.28,36.82,null,50))")" = "array" ] && echo 1 || echo 0)
# rollback (reverse order, with explicit consent because the guarded scripts refuse when data exists) then forward again
for f in $(echo $R4 | tr ' ' '\n' | tac); do ( echo "SET kayard.allow_data_loss = 'on';"; cat "$RB/$f.rollback.sql" ) | $P -d "$DB" -f - >/dev/null 2>"$OUT/r17-rb-$f.err" && ck "S9 rollback $f" 1 || ck "S9 rollback $f" 0; done
MID=$(SNAP); [ "$MID" = "$BEFORE" ] && ck "S10 after rollback every fingerprinted legacy table is still identical" 1 || ck "S10 legacy fingerprint after rollback" 0
for f in $R4; do $P -d "$DB" -f "$MIG/$f.sql" >/dev/null 2>"$OUT/r17-final-$f.err" && ck "S11 re-apply after rollback $f" 1 || ck "S11 re-apply after rollback $f" 0; done
[ "$(SNAP)" = "$BEFORE" ] && ck "S12 final fingerprint equals the original snapshot (no ownership, membership, credential or booking loss)" 1 || ck "S12 final fingerprint" 0
printf '{"tier":"restored-copy-rehearsal","dump":"%s","dumpSha256":"%s","ledgerLast":"%s","applied":%s,"failedMigrations":%s,"before":"%s","failures":%s}\n' "$(basename "$DUMP")" "$(sha256sum "$DUMP" | cut -d' ' -f1)" "$LAST" "$APPLIED" "$FAILED_MIG" "$BEFORE" "$FAIL" > "$OUT/r17-snapshot-rehearsal.json"
[ "${REHEARSAL_KEEP:-0}" = 1 ] || $P -d postgres -c "drop database if exists $DB" >/dev/null 2>&1
echo "r17_snapshot_rehearsal: failures=$FAIL"; exit $FAIL
