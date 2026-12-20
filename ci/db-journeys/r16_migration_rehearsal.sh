#!/usr/bin/env bash
# R16 migration rehearsal (Phase 15) on a DISPOSABLE database: builds the schema from every migration BEFORE R16, seeds synthetic legacy rows,
# records before-counts and row hashes, applies the two R16 migrations (twice, to prove idempotency), then proves nothing legacy changed.
# EVIDENCE TIER: disposable local. This is NOT a restored-hosted-copy rehearsal (BLOCKED: no snapshot). Loopback + kayard_ci* only.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; HERE="$ROOT/ci/db-journeys"
export PGHOST="${PGHOST:-127.0.0.1}" PGPORT="${PGPORT:-5432}" PGUSER="${PGUSER:-postgres}"
DB="kayard_ci_rehearsal16"; OUT="${KAYARD_CI_OUT:-$ROOT/ci/db-journeys/out}"; mkdir -p "$OUT"
case "$PGHOST" in 127.0.0.1|localhost|::1) ;; *) echo "REFUSING: not loopback"; exit 2;; esac
P="psql -X -q -v ON_ERROR_STOP=1"; Q="psql -X -At -v ON_ERROR_STOP=1 -d $DB"
$P -d postgres -c "drop database if exists $DB" -c "create database $DB" || exit 2
$P -d "$DB" -f "$HERE/bootstrap.sql" >/dev/null 2>&1 || { echo "bootstrap failed"; exit 2; }
BEFORE=0; for f in $(ls "$ROOT"/supabase/migrations/*.sql | sort); do b=$(basename "$f"); [[ "$b" < "20261201100000" ]] || continue; $P -d "$DB" -f "$f" >/dev/null 2>&1 && BEFORE=$((BEFORE+1)) || echo "pre-R16 migration failed: $b"; done
echo "pre-R16 migrations applied: $BEFORE"
FAIL=0; ck() { if [ "$2" = "1" ]; then echo "PASS $1"; else echo "FAIL $1"; FAIL=$((FAIL+1)); fi; }
# ---- seed synthetic legacy rows (no real data) ----
$P -d "$DB" <<'SQL'
insert into users (name,email,status,role) values ('o1','o1@r16.test','approved','user'),('o2','o2@r16.test','approved','user'),('s1','s1@r16.test','approved','user'),('s2','s2@r16.test','approved','user'),('c1','c1@r16.test','approved','user');
insert into inspection_providers (company_name,user_id,business_type,status,verification_status,lifecycle_stage) select 'Legacy Inspect', id,'inspection_company','active','verified','ACTIVE' from users where email='o1@r16.test';
insert into inspection_providers (company_name,user_id,business_type,status,verification_status,lifecycle_stage) select 'Legacy Garage', id,'garage_business','active','verified','ACTIVE' from users where email='o2@r16.test';
insert into inspection_staff (provider_id,user_id,role,access_role,affiliation_status,is_active,is_available) select p.id,u.id,'senior_inspector','inspector','confirmed',true,true from inspection_providers p, users u where p.company_name='Legacy Inspect' and u.email='s1@r16.test';
insert into inspection_staff (provider_id,user_id,role,access_role,affiliation_status,is_active,is_available) select p.id,u.id,'workshop_technician','technician','confirmed',true,true from inspection_providers p, users u where p.company_name='Legacy Garage' and u.email='s2@r16.test';
insert into service_jobs (provider_id,requester_id,status,idempotency_key) select p.id,u.id,st,'legacy-'||st from inspection_providers p, users u, unnest(array['requested','quoted','accepted','completed','cancelled']) st where p.company_name='Legacy Garage' and u.email='c1@r16.test';
SQL
SNAP="select 'providers='||(select count(*) from inspection_providers)||' staff='||(select count(*) from inspection_staff)||' jobs='||(select count(*) from service_jobs)||' users='||(select count(*) from users)||' h='||md5(coalesce((select string_agg(id::text||access_role||role||affiliation_status,',' order by id) from inspection_staff),'')||coalesce((select string_agg(id::text||status||coalesce(idempotency_key,''),',' order by id) from service_jobs),'')||coalesce((select string_agg(id::text||business_type||lifecycle_stage,',' order by id) from inspection_providers),''))"
B=$($Q -c "$SNAP"); echo "before: $B"
# ---- apply R16 migrations twice ----
for pass in 1 2; do for m in 20261201100000_garage_roles_and_professional_profiles 20261201110000_garage_service_operations; do $P -d "$DB" -f "$ROOT/supabase/migrations/$m.sql" >/dev/null 2>"$OUT/r16-rehearsal-$m-$pass.err" && ck "apply $m (pass $pass)" 1 || ck "apply $m (pass $pass)" 0; done; done
A=$($Q -c "$SNAP"); echo "after:  $A"
[ "$A" = "$B" ] && ck "R1 every legacy row count and row hash is identical after migration (providers, staff, jobs, users)" 1 || ck "R1 legacy rows changed" 0
ck "R2 new tables start empty" $([ "$($Q -c "select (select count(*) from professional_profiles)+(select count(*) from professional_qualifications)+(select count(*) from professional_events)+(select count(*) from garage_estimates)+(select count(*) from garage_estimate_items)+(select count(*) from garage_job_cards)")" = "0" ] && echo 1 || echo 0)
ck "R3 legacy job statuses still satisfy the widened CHECK; new statuses are accepted" $([ "$($Q -c "select count(*) from service_jobs where status in ('requested','quoted','accepted','completed','cancelled')")" = "5" ] && $Q -c "update service_jobs set status='garage_accepted' where idempotency_key='legacy-requested'; update service_jobs set status='requested' where idempotency_key='legacy-requested'" >/dev/null 2>&1 && echo 1 || echo 0)
ck "R4 an unknown job status is still refused" $($Q -c "update service_jobs set status='bogus' where idempotency_key='legacy-quoted'" >/dev/null 2>&1 && echo 0 || echo 1)
ck "R5 legacy staff roles are untouched; a garage role is refused in the INSPECTION business" $($Q -c "insert into inspection_staff (provider_id,user_id,role,access_role,affiliation_status,is_active) select p.id,u.id,'junior_inspector','mechanic','confirmed',true from inspection_providers p, users u where p.company_name='Legacy Inspect' and u.email='c1@r16.test'" >/dev/null 2>&1 && echo 0 || echo 1)
ck "R6 a garage role is accepted in the GARAGE business" $($Q -c "insert into inspection_staff (provider_id,user_id,role,access_role,affiliation_status,is_active) select p.id,u.id,'workshop_technician','mechanic','confirmed',true from inspection_providers p, users u where p.company_name='Legacy Garage' and u.email='c1@r16.test'" >/dev/null 2>&1 && echo 1 || echo 0)
ck "R7 professional_events is append-only" $($Q -c "insert into professional_profiles (user_id,profession) select id,'mechanic' from users where email='c1@r16.test'; insert into professional_events (profile_id,event_type) select id,'x' from professional_profiles limit 1; update professional_events set reason='y'" >/dev/null 2>&1 && echo 0 || echo 1)
ck "R8 new tables are not readable by anon/authenticated (RLS + revoked grants)" $([ "$($Q -c "select count(*) from information_schema.role_table_grants where table_name in ('professional_profiles','professional_qualifications','professional_events','garage_estimates','garage_estimate_items','garage_job_cards') and grantee in ('anon','authenticated','PUBLIC')")" = "0" ] && echo 1 || echo 0)
ck "R9 R16 functions are executable by service_role only" $([ "$($Q -c "select count(*) from information_schema.routine_privileges where routine_name in ('kayard_garage_request_create','kayard_garage_estimate_save','kayard_garage_job_act','kayard_professional_submit','kayard_professional_decide','kayard_professional_qualification_decide') and grantee in ('anon','authenticated','PUBLIC')")" = "0" ] && echo 1 || echo 0)
printf '{"tier":"disposable-local","hostedCopyRehearsal":"BLOCKED (no snapshot)","preR16Migrations":%s,"before":"%s","after":"%s","failures":%s}\n' "$BEFORE" "$B" "$A" "$FAIL" > "$OUT/r16-migration-rehearsal.json"
$P -d postgres -c "drop database if exists $DB" >/dev/null 2>&1
echo "r16_migration_rehearsal: failures=$FAIL"; exit $FAIL
