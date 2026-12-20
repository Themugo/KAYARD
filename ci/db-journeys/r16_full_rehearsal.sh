#!/usr/bin/env bash
# R16 + R16B full migration rehearsal on a DISPOSABLE database (Phase 15 / owner decision 4).
#   1. builds the schema from every migration BEFORE R16 and seeds SYNTHETIC legacy rows (owners, memberships, credentials, bookings, jobs);
#   2. records counts and row hashes, then applies the THREE migrations twice (idempotency);
#   3. proves legacy rows, ownership, memberships and credentials are unchanged, and tenant isolation holds;
#   4. shows the BEHAVIOUR change of the stricter rule on legacy inspectors, and the optional governed backfill that resolves it;
#   5. rehearses ROLLBACK / RECOVERY: reverse-order rollback, legacy state hash identical, then forward re-apply works again.
# EVIDENCE TIER: disposable local. It is NOT the restored-hosted-copy rehearsal (BLOCKED until the owner supplies a snapshot).
# RESTORED-COPY MODE moved to r17_snapshot_rehearsal.sh (the hosted ledger is 104 migrations behind the repository, so the copy needs the whole replay).
# Loopback + kayard_ci* only. Never touches hosted Supabase.
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; HERE="$ROOT/ci/db-journeys"
export PGHOST="${PGHOST:-127.0.0.1}" PGPORT="${PGPORT:-5432}" PGUSER="${PGUSER:-postgres}"
DB="kayard_ci_rehearsal16b"; OUT="${KAYARD_CI_OUT:-$ROOT/ci/db-journeys/out}"; mkdir -p "$OUT"
case "$PGHOST" in 127.0.0.1|localhost|::1) ;; *) echo "REFUSING: not loopback"; exit 2;; esac
P="psql -X -q -v ON_ERROR_STOP=1"; Q="psql -X -At -v ON_ERROR_STOP=1 -d $DB"; QE="psql -X -At -d $DB"
MIG="$ROOT/supabase/migrations"; RB="$ROOT/supabase/rollback"
M1=20261201100000_garage_roles_and_professional_profiles; M2=20261201110000_garage_service_operations; M3=20261202100000_professional_assignment_gate; M4=20261203100000_provider_capacity_and_nearby_reconciliation
FAIL=0; ck() { if [ "$2" = "1" ]; then echo "PASS $1"; else echo "FAIL $1"; FAIL=$((FAIL+1)); fi; }
$P -d postgres -c "drop database if exists $DB" -c "create database $DB" || exit 2
$P -d "$DB" -f "$HERE/bootstrap.sql" >/dev/null 2>&1 || { echo "bootstrap failed"; exit 2; }
MODE=synthetic
if [ -n "${REHEARSAL_DUMP:-}" ]; then echo "REFUSING: snapshot mode moved to ci/db-journeys/r17_snapshot_rehearsal.sh (it replays ALL migrations newer than the copy's ledger, not only R16-R17)"; exit 2
else
  BEFORE=0; for f in $(ls "$MIG"/*.sql | sort); do b=$(basename "$f"); [[ "$b" < "20261201100000" ]] || continue; $P -d "$DB" -f "$f" >/dev/null 2>&1 && BEFORE=$((BEFORE+1)) || echo "pre-R16 migration failed: $b"; done
  echo "pre-R16 migrations applied: $BEFORE"
  $P -d "$DB" <<'SQL'
insert into users (name,email,status,role,email_verified) values ('adm','adm@r16.test','approved','admin',true),('o1','o1@r16.test','approved','user',true),('o2','o2@r16.test','approved','user',true),
  ('legacyinsp','li@r16.test','approved','ghost_checker',true),('plaininsp','pi@r16.test','approved','user',true),('mech','mech@r16.test','approved','user',true),('c1','c1@r16.test','approved','user',true),('o3','o3@r16.test','approved','user',true);
insert into inspection_providers (company_name,user_id,business_type,status,verification_status,lifecycle_stage) select 'Legacy Inspect', id,'inspection_company','active','verified','ACTIVE' from users where email='o1@r16.test';
insert into inspection_providers (company_name,user_id,business_type,status,verification_status,lifecycle_stage) select 'Legacy Garage', id,'garage_business','active','verified','ACTIVE' from users where email='o2@r16.test';
insert into inspection_providers (company_name,user_id,business_type,status,verification_status,lifecycle_stage) select 'Other Inspect', id,'inspection_company','active','verified','ACTIVE' from users where email='o3@r16.test';
insert into inspection_staff (provider_id,user_id,role,access_role,affiliation_status,is_active,is_available) select p.id,u.id,'senior_inspector','inspector','confirmed',true,true from inspection_providers p, users u where p.company_name='Legacy Inspect' and u.email in ('li@r16.test','pi@r16.test');
insert into inspection_staff (provider_id,user_id,role,access_role,affiliation_status,is_active,is_available) select p.id,u.id,'workshop_technician','technician','confirmed',true,true from inspection_providers p, users u where p.company_name='Legacy Garage' and u.email='mech@r16.test';
insert into inspector_applications (user_id,full_name,email,phone,id_number,location,status) select id,'Legacy Insp','li@r16.test','0712345678','12345678','Nairobi','approved' from users where email='li@r16.test';
insert into provider_credentials (provider_id) select id from inspection_providers where company_name='Legacy Inspect';
insert into inspection_bookings (booking_reference,provider_id,customer_id,status,payment_status) select 'RH-1',p.id,u.id,'booked','fully_paid' from inspection_providers p, users u where p.company_name='Legacy Inspect' and u.email='c1@r16.test';
insert into inspection_bookings (booking_reference,provider_id,customer_id,status,payment_status) select 'RH-2',p.id,u.id,'booked','fully_paid' from inspection_providers p, users u where p.company_name='Other Inspect' and u.email='c1@r16.test';
insert into service_jobs (provider_id,requester_id,status,idempotency_key) select p.id,u.id,st,'legacy-'||st from inspection_providers p, users u, unnest(array['requested','quoted','accepted','completed','cancelled']) st where p.company_name='Legacy Garage' and u.email='c1@r16.test';
SQL
fi
SNAP="select 'users='||(select count(*) from users)||' providers='||(select count(*) from inspection_providers)||' staff='||(select count(*) from inspection_staff)||' bookings='||(select count(*) from inspection_bookings)||' jobs='||(select count(*) from service_jobs)||' creds='||(select count(*) from provider_credentials)||' apps='||(select count(*) from inspector_applications)||' h='||md5(
  coalesce((select string_agg(id::text||role||status,',' order by id) from users),'')||
  coalesce((select string_agg(id::text||coalesce(user_id::text,'')||coalesce(business_type,'')||status||verification_status||lifecycle_stage,',' order by id) from inspection_providers),'')||
  coalesce((select string_agg(id::text||provider_id::text||coalesce(user_id::text,'')||role||access_role||affiliation_status||is_active::text,',' order by id) from inspection_staff),'')||
  coalesce((select string_agg(id::text||provider_id::text||status||coalesce(assigned_staff_id::text,''),',' order by id) from inspection_bookings),'')||
  coalesce((select string_agg(id::text||status||coalesce(idempotency_key,''),',' order by id) from service_jobs),'')||
  coalesce((select string_agg(id::text||provider_id::text||coalesce(verification_status,''),',' order by id) from provider_credentials),'')||
  coalesce((select string_agg(id::text||status,',' order by id) from inspector_applications),''))"
B=$($Q -c "$SNAP"); echo "before:   $B"
# ---- apply all three migrations twice ----
for pass in 1 2; do for m in $M1 $M2 $M3 $M4; do $P -d "$DB" -f "$MIG/$m.sql" >/dev/null 2>"$OUT/r16full-$m-$pass.err" && ck "apply $m (pass $pass)" 1 || ck "apply $m (pass $pass)" 0; done; done
A=$($Q -c "$SNAP"); echo "after:    $A"
[ "$A" = "$B" ] && ck "F1 every legacy row count and row hash is identical after the three migrations (users, owners, memberships, bookings, jobs, credentials, applications)" 1 || ck "F1 legacy rows changed" 0
if [ "$MODE" = synthetic ]; then
ck "F2 ownership preserved: each provider is still owned by the same user" $([ "$($Q -c "select count(*) from inspection_providers p join users u on u.id=p.user_id where (p.company_name='Legacy Inspect' and u.email='o1@r16.test') or (p.company_name='Legacy Garage' and u.email='o2@r16.test') or (p.company_name='Other Inspect' and u.email='o3@r16.test')")" = "3" ] && echo 1 || echo 0)
ck "F3 memberships preserved: 3 confirmed members, roles unchanged" $([ "$($Q -c "select count(*) from inspection_staff where affiliation_status='confirmed' and is_active and ((access_role='inspector' and role='senior_inspector') or (access_role='technician' and role='workshop_technician'))")" = "3" ] && echo 1 || echo 0)
ck "F4 credentials preserved: the provider credential row and the approved inspector application are intact" $([ "$($Q -c "select (select count(*) from provider_credentials)||'/'||(select count(*) from inspector_applications where status='approved')")" = "1/1" ] && echo 1 || echo 0)
ck "F5 new tables start empty" $([ "$($Q -c "select (select count(*) from professional_profiles)+(select count(*) from professional_qualifications)+(select count(*) from professional_events)+(select count(*) from garage_estimates)+(select count(*) from garage_job_cards)")" = "0" ] && echo 1 || echo 0)
# ---- tenant isolation after migration (the same SQL the API uses) ----
O1=$($Q -c "select id from users where email='o1@r16.test'"); O3=$($Q -c "select id from users where email='o3@r16.test'"); O2=$($Q -c "select id from users where email='o2@r16.test'")
BK1=$($Q -c "select id from inspection_bookings where booking_reference='RH-1'"); BK2=$($Q -c "select id from inspection_bookings where booking_reference='RH-2'")
LI=$($Q -c "select id from users where email='li@r16.test'"); PI=$($Q -c "select id from users where email='pi@r16.test'"); MECH=$($Q -c "select id from users where email='mech@r16.test'")
SLI=$($Q -c "select id from inspection_staff where user_id='$LI'"); SPI=$($Q -c "select id from inspection_staff where user_id='$PI'")
ck "F6 tenant isolation: owner of business B cannot access business A's booking (and vice-versa)" $([ "$($Q -c "select (kayard_org_booking_access('$BK1','$O3') is null)::text||(kayard_org_booking_access('$BK2','$O1') is null)::text||(kayard_org_booking_access('$BK1','$O1') is not null)::text")" = "truetruetrue" ] && echo 1 || echo 0)
ck "F7 tenant isolation: a member of A cannot act on B's booking and a garage member sees no inspection booking" $([ "$($Q -c "select (kayard_org_booking_access('$BK2','$LI') is null)::text||(kayard_org_booking_access('$BK1','$MECH') is null)::text")" = "truetrue" ] && echo 1 || echo 0)
# ---- behaviour impact of the stricter rule (owner decision 1) ----
try() { $QE -c "$1" 2>&1; }
asg() { try "select kayard_org_booking_assign('$O1','$BK1','$1')"; }
ck "G1 IMPACT: a legacy ghost_checker inspector with no professional profile can no longer be assigned (ORG_PROFESSIONAL_NOT_VERIFIED)" $(o=$(asg $SLI); case "$o" in *ORG_PROFESSIONAL_NOT_VERIFIED*) echo 1;; *) echo 0;; esac)
ck "G2 IMPACT: a plain-user inspector with no profile cannot be assigned either" $(o=$(asg $SPI); case "$o" in *ORG_PROFESSIONAL_NOT_VERIFIED*) echo 1;; *) echo 0;; esac)
# ---- the OPTIONAL governed backfill (R17: DRAFT shells only, never approval; dry-run default; explicit confirmation to write) ----
BF="$ROOT/scripts/sql/r16b-optional-backfill-legacy-inspectors.sql"
$P -d "$DB" -v admin_email=adm@r16.test -f "$BF" >"$OUT/r16full-backfill-dry.out" 2>&1
ck "G3a backfill DRY RUN (the default) writes nothing and lists the candidate" $([ "$($Q -c "select count(*) from professional_profiles")" = "0" ] && grep -q "legacyinsp\|li@r16.test" "$OUT/r16full-backfill-dry.out" && echo 1 || echo 0)
$P -d "$DB" -v admin_email=adm@r16.test -v commit=yes -f "$BF" >/dev/null 2>&1
ck "G3b commit WITHOUT the written-approval confirmation still writes nothing" $([ "$($Q -c "select count(*) from professional_profiles")" = "0" ] && echo 1 || echo 0)
$P -d "$DB" -v admin_email=adm@r16.test -v commit=yes -v confirm=I_HAVE_WRITTEN_OWNER_APPROVAL -f "$BF" >"$OUT/r16full-backfill.out" 2>&1
ck "G3 confirmed backfill creates ONE DRAFT profile (linked to the legacy application, NOT approved, ZERO qualifications) and one audit event, for the ghost_checker only" $([ "$($Q -c "select (select count(*) from professional_profiles where user_id='$LI' and status='draft' and legacy_application_id is not null)||'/'||(select count(*) from professional_profiles where user_id='$PI')||'/'||(select count(*) from professional_qualifications)||'/'||(select count(*) from professional_events where event_type='backfill_legacy_inspector')")" = "1/0/0/1" ] && echo 1 || echo 0)
ck "G4 after the backfill the legacy inspector is STILL not assignable (automatic approval never happens)" $(o=$(asg $SLI); case "$o" in *ORG_PROFESSIONAL_NOT_VERIFIED*) echo 1;; *) echo 0;; esac)
$P -d "$DB" -c "update professional_profiles set status='approved', decided_at=now(), decided_by=(select id from users where email='adm@r16.test') where user_id='$LI'" >/dev/null 2>&1
ck "G4b only after an explicit ADMIN approval (simulated here by the decision update) does the same person become assignable; the plain-user inspector still is not" $(r1=$(asg $SLI); r2=$(asg $SPI); case "$r1" in *inspector_assigned*) case "$r2" in *ORG_PROFESSIONAL_NOT_VERIFIED*) echo 1;; *) echo 0;; esac;; *) echo 0;; esac)
$P -d "$DB" -v admin_email=adm@r16.test -v commit=yes -v confirm=I_HAVE_WRITTEN_OWNER_APPROVAL -f "$BF" >/dev/null 2>&1
ck "G5 the backfill is idempotent and never touches an existing profile (no duplicate, status stays approved)" $([ "$($Q -c "select (select count(*) from professional_profiles where user_id='$LI')||'/'||(select status from professional_profiles where user_id='$LI')||'/'||(select count(*) from professional_events where event_type='backfill_legacy_inspector')")" = "1/approved/1" ] && echo 1 || echo 0)
fi
# ---- ROLLBACK / RECOVERY rehearsal ----
POST=$($Q -c "$SNAP")
if [ "$MODE" = synthetic ]; then
$Q -c "insert into garage_job_cards (job_id, provider_id) select id, provider_id from service_jobs limit 1" >/dev/null 2>&1
$P -d "$DB" -f "$RB/$M2.rollback.sql" >/dev/null 2>&1 && ck "RB2 migration-2 rollback REFUSES to drop garage tables holding a job card without explicit data-loss consent" 0 || ck "RB2 migration-2 rollback REFUSES to drop garage tables holding a job card without explicit data-loss consent" 1
fi
$P -d "$DB" -f "$RB/$M4.rollback.sql" >/dev/null 2>"$OUT/r16full-rb-$M4.err" && ck "RB rollback $M4 (capacity functions dropped; nearby function restored to the hosted-captured definition; garage request function restored)" 1 || ck "RB rollback $M4" 0
ck "RB0 after the R17 rollback kayard_provider_capacity is gone" $([ "$($Q -c "select count(*) from pg_proc where proname in ('kayard_provider_capacity','kayard_provider_capacities','kayard_assignments_needing_attention')")" = "0" ] && echo 1 || echo 0)
$P -d "$DB" -f "$RB/$M3.rollback.sql" >/dev/null 2>"$OUT/r16full-rb-$M3.err" && ck "RB rollback $M3 (restores the four original functions, drops the two helpers)" 1 || ck "RB rollback $M3" 0
( echo "SET kayard.allow_data_loss = 'on';"; cat "$RB/$M2.rollback.sql" ) | $P -d "$DB" -f - >/dev/null 2>"$OUT/r16full-rb-$M2.err" && ck "RB rollback $M2 with explicit consent" 1 || ck "RB rollback $M2 with explicit consent" 0
if [ "$MODE" = synthetic ]; then
ck "RB1 after the gate rollback the two gate helper functions are gone" $([ "$($Q -c "select count(*) from pg_proc where proname in ('kayard_professional_valid','kayard_professional_grant_from_application')")" = "0" ] && echo 1 || echo 0)
fi
# migration-1 rollback must refuse while profile data / garage roles exist (safety), then succeed with consent after reassigning
if [ "$MODE" = synthetic ]; then
$P -d "$DB" -f "$RB/$M1.rollback.sql" >/dev/null 2>&1 && ck "RB3 migration-1 rollback REFUSES while professional data exists and no consent was given" 0 || ck "RB3 migration-1 rollback REFUSES while professional data exists and no consent was given" 1
( echo "SET kayard.allow_data_loss = 'on';"; cat "$RB/$M1.rollback.sql" ) | $P -d "$DB" -f - >/dev/null 2>"$OUT/r16full-rb-$M1.err" && ck "RB4 migration-1 rollback succeeds with explicit consent (no garage-role members existed)" 1 || ck "RB4 migration-1 rollback with consent" 0
else
$P -d "$DB" -f "$RB/$M1.rollback.sql" >/dev/null 2>&1; true
fi
R=$($Q -c "$SNAP")
if [ "$MODE" = synthetic ]; then
# the legacy hash must equal the original after a full rollback EXCEPT rows deliberately created by the rehearsal (profile/backfill do not touch hashed tables)
[ "$R" = "$POST" ] && ck "RB5 the full reverse-order rollback leaves every legacy row byte-identical to its state immediately before rollback" 1 || { echo "pre : $B"; echo "post: $R"; ck "RB5 legacy state hash after full rollback" 0; }
ck "RB6 old definitions are back: staff access_role CHECK is the original 7 roles; garage roles refused again" $($Q -c "insert into inspection_staff (provider_id,user_id,role,access_role,affiliation_status,is_active) select p.id,u.id,'workshop_technician','mechanic','confirmed',true from inspection_providers p, users u where p.company_name='Legacy Garage' and u.email='c1@r16.test'" >/dev/null 2>&1 && echo 0 || echo 1)
fi
# ---- forward RE-APPLY after rollback (recovery path) ----
for m in $M1 $M2 $M3 $M4; do $P -d "$DB" -f "$MIG/$m.sql" >/dev/null 2>"$OUT/r16full-reapply-$m.err" && ck "RC re-apply $m after rollback" 1 || ck "RC re-apply $m after rollback" 0; done
R2=$($Q -c "$SNAP"); [ "$R2" = "$POST" ] && ck "RC1 after re-applying, legacy rows are still identical to their pre-rollback state" 1 || ck "RC1 legacy hash after re-apply" 0
ck "RC2 the gate is back in force after recovery" $([ "$($Q -c "select count(*) from pg_proc where proname='kayard_professional_valid'")" = "1" ] && echo 1 || echo 0)
printf '{"tier":"%s","mode":"%s","hostedCopyRehearsal":"%s","preR16Migrations":"%s","before":"%s","after":"%s","failures":%s}\n' "disposable-local" "$MODE" "$([ $MODE = snapshot ] && echo 'RESTORED COPY SUPPLIED BY OWNER (see log)' || echo 'BLOCKED (no snapshot)')" "$BEFORE" "$B" "$A" "$FAIL" > "$OUT/r16-full-rehearsal.json"
$P -d postgres -c "drop database if exists $DB" >/dev/null 2>&1
echo "r16_full_rehearsal ($MODE): failures=$FAIL"; exit $FAIL
