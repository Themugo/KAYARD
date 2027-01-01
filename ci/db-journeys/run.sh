#!/usr/bin/env bash
# Disposable-database journey runner. NEEDS NO PRODUCTION CREDENTIALS and refuses to run against anything but loopback.
# Requirements: PostgreSQL 14+ superuser on loopback (PGHOST/PGPORT/PGUSER[/PGPASSWORD]), postgrest binary (POSTGREST_BIN),
#   redis-server, Node 22, `npm ci` done in backend/. Usage: ci/db-journeys/run.sh   (from the repository root)
set -uo pipefail
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; HERE="$ROOT/ci/db-journeys"
export PGHOST="${PGHOST:-127.0.0.1}" PGPORT="${PGPORT:-5432}" PGUSER="${PGUSER:-postgres}"
DB="${KAYARD_CI_DB:-kayard_ci}"; OUT="${KAYARD_CI_OUT:-$ROOT/ci/db-journeys/out}"
# Use ports below Linux’s default ephemeral range to avoid collisions with outbound connections.
PGRST_PORT="${PGRST_PORT:-16440}"; PROXY_PORT="${PROXY_PORT:-16441}"; REDIS_PORT="${REDIS_PORT:-6391}"; API_PORT="${API_PORT:-5065}"; STUB_PORT="${CLOUDINARY_STUB_PORT:-9443}"
POSTGREST_BIN="${POSTGREST_BIN:-postgrest}"
case "$PGHOST" in 127.0.0.1|localhost|::1) ;; *) echo "REFUSING: PGHOST=$PGHOST is not loopback"; exit 2;; esac
[[ "$DB" =~ ^kayard_(t|ci|test|recon|journey)[a-z0-9_]*$ ]] || { echo "REFUSING: database name $DB is not a disposable name"; exit 2; }
env | grep -Eq '^(SUPABASE_URL|SUPABASE_SERVICE_ROLE_KEY)=.*supabase\.co' && { echo "REFUSING: a hosted Supabase URL/key is set in the environment"; exit 2; }
mkdir -p "$OUT"; : > "$OUT/summary.txt"; PIDS=()
export KAYARD_CI_OUT="$OUT"
if [ "${KAYARD_CI_FULL_CERTIFICATION:-0}" = 1 ]; then
  if [ -n "${ONLY_JOURNEYS:-}${KAYARD_CI_SKIP_MIGRATIONS:-}" ] || [ "${KAYARD_CI_BROWSER:-0}" != 1 ]; then
    echo "overall=FAIL (full certification requires every migration and browser journey)" | tee -a "$OUT/summary.txt"
    exit 2
  fi
fi
# Fail before creating or dropping a database when an externally owned listener
# occupies a required port. A subsequent bind race is caught by PID/read checks.
if ! node "$HERE/stack-readiness.mjs" ports "$PGRST_PORT" "$PROXY_PORT" "$REDIS_PORT" "$API_PORT" "$STUB_PORT" >"$OUT/port-preflight.log" 2>&1; then
  cat "$OUT/port-preflight.log"
  echo "overall=FAIL (stack port preflight)" | tee -a "$OUT/summary.txt"
  exit 2
fi
cleanup() {
  for p in "${PIDS[@]:-}"; do kill "$p" 2>/dev/null; done; sleep 1
  { echo "cleanup $(date -u +%FT%TZ)"; for p in "${PIDS[@]:-}"; do kill -0 "$p" 2>/dev/null && echo "pid $p STILL RUNNING" || echo "pid $p stopped"; done
    if [ "${KAYARD_CI_KEEP_DB:-0}" != 1 ] && [[ "$DB" =~ ^kayard_(ci|test|journey)[a-z0-9_]*$ ]]; then
      $P -d postgres -c "select pg_terminate_backend(pid) from pg_stat_activity where datname='$DB'" >/dev/null 2>&1; $P -d postgres -c "drop database if exists $DB" >/dev/null 2>&1 && echo "database $DB dropped" || echo "database $DB drop FAILED"
    else echo "database $DB kept (KAYARD_CI_KEEP_DB=1 or non-ephemeral name)"; fi
    for port in $PGRST_PORT $PROXY_PORT $REDIS_PORT $API_PORT $STUB_PORT; do (exec 3<>/dev/tcp/127.0.0.1/$port) 2>/dev/null && echo "port $port STILL LISTENING" || echo "port $port closed"; done
  } >"$OUT/cleanup.txt" 2>&1
}; trap cleanup EXIT
P="psql -X -q -v ON_ERROR_STOP=1"
rand() { node -e "process.stdout.write(require('crypto').randomBytes(24).toString('hex'))"; }
JWT_SECRET="$(rand)"; APW="$(rand)"; API_JWT_SECRET="$(rand)"
$P -d postgres -c "select pg_terminate_backend(pid) from pg_stat_activity where datname='$DB'" >/dev/null
$P -d postgres -c "drop database if exists $DB" -c "create database $DB" || exit 2
$P -d "$DB" -f "$HERE/bootstrap.sql" || { echo "bootstrap failed"; exit 2; }
$P -d "$DB" -c "alter role authenticator password '$APW'"
FAILED_MIG=0; N=0; : > "$OUT/migrations.txt"
for f in "$ROOT"/supabase/migrations/*.sql; do
  case " ${KAYARD_CI_SKIP_MIGRATIONS:-} " in *" $(basename "$f") "*) echo "SKIPPED $(basename "$f")" >>"$OUT/migrations.txt"; continue;; esac
  N=$((N+1)); if ! $P -d "$DB" -f "$f" >"$OUT/mig.tmp" 2>&1; then FAILED_MIG=$((FAILED_MIG+1)); echo "FAILED $(basename "$f")" >>"$OUT/migrations.txt"; echo "MIGRATION FAILED: $(basename "$f")" | tee -a "$OUT/summary.txt"; cp "$OUT/mig.tmp" "$OUT/migration-$(basename "$f").log"; tail -20 "$OUT/mig.tmp" | tee -a "$OUT/summary.txt"; else echo "OK     $(basename "$f")" >>"$OUT/migrations.txt"; fi
done
echo "migrations applied: $((N-FAILED_MIG))/$N" | tee -a "$OUT/summary.txt"
if [ "$N" -eq 0 ] || [ "$FAILED_MIG" -ne 0 ]; then echo "overall=FAIL (migration gate)" | tee -a "$OUT/summary.txt"; exit 1; fi
$P -d "$DB" -f "$HERE/security_contract.sql" >"$OUT/security-contract.log" 2>&1 || { echo "overall=FAIL (database security contract)" | tee -a "$OUT/summary.txt"; exit 1; }
SR_JWT="$(JWT_SECRET="$API_JWT_SECRET" node -e "
const c=require('crypto'),b=o=>Buffer.from(JSON.stringify(o)).toString('base64url');
const h=b({alg:'HS256',typ:'JWT'}),p=b({role:'service_role',iss:'ci',exp:Math.floor(Date.now()/1000)+86400});
process.stdout.write(h+'.'+p+'.'+c.createHmac('sha256',process.env.JWT_SECRET).update(h+'.'+p).digest('base64url'))")"
cat > "$OUT/pgrst.conf" <<EOF
db-uri = "postgres://authenticator:$APW@$PGHOST:$PGPORT/$DB"
db-schemas = "public"
db-max-rows = 1000
db-anon-role = "anon"
jwt-secret = "$API_JWT_SECRET"
server-host = "127.0.0.1"
server-port = $PGRST_PORT
EOF
"$POSTGREST_BIN" "$OUT/pgrst.conf" >"$OUT/postgrest.log" 2>&1 & PIDS+=($!)
PGRST_PORT=$PGRST_PORT PROXY_PORT=$PROXY_PORT node "$HERE/rest_prefix_proxy.cjs" >"$OUT/proxy.log" 2>&1 & PIDS+=($!)
redis-server --port "$REDIS_PORT" --save "" --appendonly no --bind 127.0.0.1 >"$OUT/redis.log" 2>&1 & PIDS+=($!)
# Local Cloudinary-compatible stub (loopback only): lets the REAL photo upload/destroy code run without internet. It is not Cloudinary.
export CLOUDINARY_STUB_LOG="$OUT/cloudinary-stub.log" CLOUDINARY_STUB_FAIL_FILE="$OUT/cloudinary-stub.fail" CLOUDINARY_STUB_PORT="$STUB_PORT"
node "$HERE/cloudinary_stub.cjs" >"$OUT/cloudinary-stub.out" 2>&1 & PIDS+=($!)
stack_fail() {
  echo "overall=FAIL (stack readiness: $1)" | tee -a "$OUT/summary.txt"
  for log in postgrest.log proxy.log redis.log cloudinary-stub.out backend.log; do
    [ ! -f "$OUT/$log" ] || tail -10 "$OUT/$log"
  done
  exit 2
}
children_alive() { for p in "${PIDS[@]}"; do kill -0 "$p" 2>/dev/null || return 1; done; }
rest_ready() {
  KAYARD_CI_PROBE_TOKEN="$SR_JWT" node "$HERE/stack-readiness.mjs" rest "$PGRST_PORT" '/users?select=id&limit=1' &&
  KAYARD_CI_PROBE_TOKEN="$SR_JWT" node "$HERE/stack-readiness.mjs" rest "$PROXY_PORT" '/rest/v1/users?select=id&limit=1'
}
UP=0
for i in $(seq 1 30); do
  children_alive || stack_fail "a dependency exited before startup"
  if rest_ready && [ "$(redis-cli -h 127.0.0.1 -p "$REDIS_PORT" ping 2>/dev/null)" = PONG ] &&
    curl -fsS -m 2 "http://127.0.0.1:$STUB_PORT/" >/dev/null; then UP=1; break; fi
  sleep 1
done
[ "$UP" = 1 ] || stack_fail "authenticated PostgREST/proxy, Redis, or stub probe failed"
( cd "$ROOT/backend" && exec env NODE_ENV=development AUCTION_COMMITMENT_ONLY_CERTIFIED=true PORT=$API_PORT JWT_SECRET="$JWT_SECRET" SUPABASE_URL="http://127.0.0.1:$PROXY_PORT" SUPABASE_SERVICE_ROLE_KEY="$SR_JWT" \
  REDIS_URL="redis://127.0.0.1:$REDIS_PORT" CLOUDINARY_CLOUD_NAME=disposable-local-placeholder CLOUDINARY_API_KEY=placeholder CLOUDINARY_API_SECRET=placeholder \
  CLOUDINARY_URL="cloudinary://placeholder:placeholder@disposable-local-placeholder?upload_prefix=http://127.0.0.1:$STUB_PORT" \
  AUTH_RATE_LIMIT_MAX=100000 RATE_LIMIT_MAX=1000000 ADMIN_RATE_LIMIT_MAX=1000000 VERIFICATION_RATE_LIMIT_MAX=100000 REGISTRATION_RATE_LIMIT_MAX=100000 REGISTRATION_IP_RATE_LIMIT_MAX=100000 RECOVERY_RATE_LIMIT_MAX=100000 \
  CREATE_RATE_LIMIT_MAX=100000 \
  PAYMENT_RATE_LIMIT_MAX=1000 INVITATION_RATE_LIMIT_MAX=100000 BREVO_API_KEY=ci-stub-not-a-real-key BREVO_FROM_EMAIL=noreply@example.test FRONTEND_URL="http://127.0.0.1:5173" BREVO_STUB_LOG="$OUT/brevo-stub.log" BREVO_STUB_FAIL_FILE="$OUT/brevo-stub.fail" NODE_OPTIONS="--require $HERE/brevo_stub.cjs" MPESA_ENV=production WEBHOIST_EMAIL="${WEBHOIST_EMAIL:-ci-owner@example.test}" node bootstrap.js >"$OUT/backend.log" 2>&1 ) & PIDS+=($!)
UP=0
for i in $(seq 1 60); do
  children_alive || stack_fail "a dependency or backend exited before readiness"
  if node "$HERE/stack-readiness.mjs" backend "$API_PORT"; then UP=1; break; fi
  sleep 1
done
[ "$UP" = 1 ] || stack_fail "backend database readiness probe failed"
{ echo "stack up $(date -u +%FT%TZ)"; echo "postgres: $($P -d postgres -At -c 'show server_version')"; echo "postgrest: $("$POSTGREST_BIN" --version 2>&1 | head -1)"; echo "node: $(node -v)"; echo "redis: $(redis-server --version 2>&1 | head -1)"; echo "ports: pgrst=$PGRST_PORT proxy=$PROXY_PORT redis=$REDIS_PORT api=$API_PORT"; echo "backend readiness: $(curl -fsS -m 2 http://127.0.0.1:$API_PORT/api/health/ready | cut -c1-120)"; echo "authenticated REST/proxy table reads: PASS"; } >"$OUT/stack.txt" 2>&1
$P -d "$DB" -c "notify pgrst, 'reload schema'"; sleep 2
export KAYARD_JOURNEY_BASE="http://127.0.0.1:$API_PORT" KAYARD_JOURNEY_DB="$DB"
RC=0
LEG="$ROOT/docs/handover/ALIGNMENT-VERIFICATION-20261121/evidence/journeys"
# TEST-ONLY: flush the DISPOSABLE loopback redis before each journey so one journey cannot exhaust another one's rate-limit budget. Production limiters are never changed; no reset endpoint exists.
run_j() { local name="$1"; shift;
  children_alive && rest_ready && node "$HERE/stack-readiness.mjs" backend "$API_PORT" || stack_fail "dependency lost readiness before $name"
   # browser journeys spawn their own vite dev server through npx; killing npx leaves the node child alive, which then answers on the next journey's fixed port with a stale API target. Reap them before every journey.
  pkill -f 'node_modules/.bin/vite --port 51' >/dev/null 2>&1 || true; if [ "${KAYARD_CI_ISOLATE_LIMITERS:-1}" = 1 ]; then redis-cli -h 127.0.0.1 -p "$REDIS_PORT" flushall >/dev/null 2>&1 || true; fi; ( cd "$1" && shift && timeout "$([ "$name" = 35_write_endpoint_authorization ] && echo 900 || echo "${JOURNEY_TIMEOUT:-280}")" node "$@" ) >"$OUT/$name.log" 2>&1; local rc=$?; local fails; fails=$(grep -c '^FAIL' "$OUT/$name.log"); echo "$name exit=$rc fails=$fails" | tee -a "$OUT/summary.txt"; if [ "$rc" != 0 ] || [ "$fails" != 0 ]; then RC=1; tail -40 "$OUT/$name.log"; fi; }
# Legacy chain (state passes through state.json in the working dir): registration, personal listing + moderation, enquiry, offers, payments gate, inspection, dealer, capabilities.
WORK="$(mktemp -d)"; cp "$LEG"/*.mjs "$WORK"/
for j in j1_registration_idempotency j1_personal_register_login j2 j3 j4_offers j5 j6 j7 j8 j9_capabilities j10_legacy_and_dealer; do [ -n "${ONLY_JOURNEYS:-}" ] && continue; run_j "legacy-$j" "$WORK" "$j.mjs"; done
# financial reconciliation journey: drives the real payment callback + escrow API, and reads the backend model layer (loopback key generated above)
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 19_dealer_ledger_reconciliation "*) true;; *) false;; esac; then SUPABASE_URL="http://127.0.0.1:$PROXY_PORT" SUPABASE_SERVICE_ROLE_KEY="$SR_JWT" run_j 19_dealer_ledger_reconciliation "$HERE" 19_dealer_ledger_reconciliation.mjs; fi
for j in 03_reconciliation_issues 05_offer_payment 07_personal_listing_management 09_dealer_listing_lifecycle 10_dealer_banking 11_dealer_publish_pause 12_dealer_named_journeys 13_listing_number_stress 15_listing_creation_idempotency 14_staff_role_write_matrix 16_isolation_and_sessions 17_team_invitation_lifecycle 18_dealer_command_centre 21_invitation_first_onboarding 22_employment_lifecycle 23_dealer_launch_flows 24_scope_correction 25_temporary_duties_bulk 26_admin_console 27_customer_care 28_support_and_moderation 29_permission_matrix 30_personal_accounts_and_dealer_suspension 31_admin_workflow_closure 32_route_api_authorization 33_governance_decisions 34_readonly_route_write_paths 35_write_endpoint_authorization 36_first_dealer_lifecycle 37_storefront_isolation_notifications 99_browser_hold; do if [ -n "${ONLY_JOURNEYS:-}" ]; then case " $ONLY_JOURNEYS " in *" $j "*) ;; *) continue;; esac; fi; run_j "$j" "$HERE" "$j.mjs"; done
# auction money flow: drives the real API, and imports the success-fee service (needs the loopback key generated above)
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 38_auction_money_flow "*) true;; *) false;; esac; then SUPABASE_URL="http://127.0.0.1:$PROXY_PORT" SUPABASE_SERVICE_ROLE_KEY="$SR_JWT" run_j 38_auction_money_flow "$HERE" 38_auction_money_flow.mjs; fi
# auction communications: reads the loopback Brevo stub log; the journey process itself sends mail (services imported in-process), so it preloads the same stub
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 39_auction_comms_delivery "*) true;; *) false;; esac; then BREVO_API_KEY=ci-stub-not-a-real-key BREVO_FROM_EMAIL=noreply@example.test FRONTEND_URL="http://127.0.0.1:5173" BREVO_STUB_LOG="$OUT/brevo-stub.log" BREVO_STUB_FAIL_FILE="$OUT/brevo-stub.fail" KAYARD_CI_OUT="$OUT" NODE_OPTIONS="--require $HERE/brevo_stub.cjs" SUPABASE_URL="http://127.0.0.1:$PROXY_PORT" SUPABASE_SERVICE_ROLE_KEY="$SR_JWT" run_j 39_auction_comms_delivery "$HERE" 39_auction_comms_delivery.mjs; fi
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 40_payment_receipts "*) true;; *) false;; esac; then BREVO_API_KEY=ci-stub-not-a-real-key BREVO_FROM_EMAIL=noreply@example.test FRONTEND_URL="http://127.0.0.1:5173" BREVO_STUB_LOG="$OUT/brevo-stub.log" BREVO_STUB_FAIL_FILE="$OUT/brevo-stub.fail" KAYARD_CI_OUT="$OUT" NODE_OPTIONS="--require $HERE/brevo_stub.cjs" SUPABASE_URL="http://127.0.0.1:$PROXY_PORT" SUPABASE_SERVICE_ROLE_KEY="$SR_JWT" run_j 40_payment_receipts "$HERE" 40_payment_receipts.mjs; fi
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 41_dealer_balance_methods "*) true;; *) false;; esac; then KAYARD_CI_OUT="$OUT" run_j 41_dealer_balance_methods "$HERE" 41_dealer_balance_methods.mjs; fi
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 42_admin_delivery_ops "*) true;; *) false;; esac; then BREVO_STUB_LOG="$OUT/brevo-stub.log" KAYARD_CI_OUT="$OUT" run_j 42_admin_delivery_ops "$HERE" 42_admin_delivery_ops.mjs; fi
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 44_auto_services_two_models "*) true;; *) false;; esac; then KAYARD_CI_OUT="$OUT" run_j 44_auto_services_two_models "$HERE" 44_auto_services_two_models.mjs; fi
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 46_r15_legacy_inspector_and_tenant_isolation "*) true;; *) false;; esac; then KAYARD_CI_OUT="$OUT" run_j 46_r15_legacy_inspector_and_tenant_isolation "$HERE" 46_r15_legacy_inspector_and_tenant_isolation.mjs; fi
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 49_r16_garage_and_professionals "*) true;; *) false;; esac; then KAYARD_CI_OUT="$OUT" run_j 49_r16_garage_and_professionals "$HERE" 49_r16_garage_and_professionals.mjs; fi
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 51_r16b_professional_assignment_gate "*) true;; *) false;; esac; then KAYARD_CI_OUT="$OUT" run_j 51_r16b_professional_assignment_gate "$HERE" 51_r16b_professional_assignment_gate.mjs; fi
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 52_r17_capacity_nearby_and_isolation "*) true;; *) false;; esac; then KAYARD_CI_OUT="$OUT" run_j 52_r17_capacity_nearby_and_isolation "$HERE" 52_r17_capacity_nearby_and_isolation.mjs; fi
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 70_provider_business_lifecycle "*) true;; *) false;; esac; then KAYARD_CI_OUT="$OUT" run_j 70_provider_business_lifecycle "$HERE" 70_provider_business_lifecycle.mjs; fi
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 71_provider_fee_terms "*) true;; *) false;; esac; then KAYARD_CI_OUT="$OUT" run_j 71_provider_fee_terms "$HERE" 71_provider_fee_terms.mjs; fi
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 72_pre_rename_database_compat "*) true;; *) false;; esac; then KAYARD_CI_OUT="$OUT" run_j 72_pre_rename_database_compat "$HERE" 72_pre_rename_database_compat.mjs; fi
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 53_dealer_independence "*) true;; *) false;; esac; then KAYARD_CI_OUT="$OUT" run_j 53_dealer_independence "$HERE" 53_dealer_independence.mjs; fi
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 54_public_content_cms "*) true;; *) false;; esac; then KAYARD_CI_OUT="$OUT" run_j 54_public_content_cms "$HERE" 54_public_content_cms.mjs; fi
if [ -n "${KAYARD_CI_BROWSER:-}" ] && { [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 55_public_content_browser "*) true;; *) false;; esac; }; then JOURNEY_TIMEOUT=600 KAYARD_CI_OUT="$OUT" run_j 55_public_content_browser "$HERE" 55_public_content_browser.mjs; fi # real-browser journey: opt-in
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 56_body_type_search "*) true;; *) false;; esac; then KAYARD_CI_OUT="$OUT" run_j 56_body_type_search "$HERE" 56_body_type_search.mjs; fi
if [ -n "${KAYARD_CI_BROWSER:-}" ] && { [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 57_footer_onboarding_browser "*) true;; *) false;; esac; }; then JOURNEY_TIMEOUT=600 KAYARD_CI_OUT="$OUT" run_j 57_footer_onboarding_browser "$HERE" 57_footer_onboarding_browser.mjs; fi # real-browser journey: opt-in
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 47_r15_migration_rehearsal "*) true;; *) false;; esac; then KAYARD_CI_OUT="$OUT" run_j 47_r15_migration_rehearsal "$HERE" 47_r15_migration_rehearsal.mjs; fi
if [ -n "${KAYARD_CI_BROWSER:-}" ] && { [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 43_browser_ui "*) true;; *) false;; esac; }; then JOURNEY_TIMEOUT=600 KAYARD_CI_OUT="$OUT" run_j 43_browser_ui "$HERE" 43_browser_ui.mjs; fi # real-browser journey: opt-in (needs Chromium + Vite); set KAYARD_CI_BROWSER=1
# model-layer journey: talks to the disposable PostgREST directly (loopback key generated above)
[ -n "${ONLY_JOURNEYS:-}" ] || SUPABASE_URL="http://127.0.0.1:$PROXY_PORT" SUPABASE_SERVICE_ROLE_KEY="$SR_JWT" run_j 06_aggregate_shim "$HERE" 06_aggregate_shim.mjs
# Strict free-dealer acceptance: real mail-stub verification and owner approval, no direct dealer status overrides.
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 58_first_dealer_free_commercial "*) true;; *) false;; esac; then KAYARD_CI_OUT="$OUT" JOURNEY_TIMEOUT=600 run_j 58_first_dealer_free_commercial "$HERE" 58_first_dealer_free_commercial.mjs; fi
# Registration + e-mail verification + password recovery lifecycle (own line so it does not collide with the shared journey list above).
{ [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 20_registration_email_lifecycle "*) true;; *) false;; esac; } && run_j 20_registration_email_lifecycle "$HERE" 20_registration_email_lifecycle.mjs
# Manual dealer auction: real HTTP through commitment, bid, outcome, balance and refund. The certification flag above is for this disposable stack only.
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 75_manual_auction_http "*) true;; *) false;; esac; then KAYARD_CI_OUT="$OUT" run_j 75_manual_auction_http "$HERE" 75_manual_auction_http.mjs; fi
# Phase 3A: SQL journey uses fixture dealers created by earlier HTTP journeys. A failure is a hard release blocker.
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 76_dealer_leads_centre "*) true;; *) false;; esac; then
  $P -d "$DB" -f "$HERE/76_dealer_leads_centre.sql" >"$OUT/76_dealer_leads_centre.log" 2>&1
  rc=$?; echo "76_dealer_leads_centre exit=$rc" | tee -a "$OUT/summary.txt"; [ "$rc" = 0 ] || RC=1
fi
# Phase 3A: populated Leads list, pipeline, conversation, narrow screens and sticky-header focus on the real stack. Requires journey 23 fixture.
if [ "${KAYARD_CI_BROWSER:-0}" = 1 ] && { [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 77_dealer_leads_browser "*) true;; *) false;; esac; }; then JOURNEY_TIMEOUT=360 KAYARD_CI_OUT="$OUT" run_j 77_dealer_leads_browser "$HERE" 77_dealer_leads_browser.mjs; fi
# Phase 3B: reconciled customer sources, server pagination and real tenant/permission checks. Requires journeys 23 and 75.
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 78_dealer_customers_centre "*) true;; *) false;; esac; then KAYARD_CI_OUT="$OUT" run_j 78_dealer_customers_centre "$HERE" 78_dealer_customers_centre.mjs; fi
# Phase 3B: browser verification uses the authoritative directory fixtures from journey 78.
if [ "${KAYARD_CI_BROWSER:-0}" = 1 ] && { [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 79_dealer_customers_browser "*) true;; *) false;; esac; }; then JOURNEY_TIMEOUT=360 KAYARD_CI_OUT="$OUT" run_j 79_dealer_customers_browser "$HERE" 79_dealer_customers_browser.mjs; fi
# Regression for the CI authorization failure: auth before replay coordination.
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 80_authenticated_idempotency_guard "*) true;; *) false;; esac; then KAYARD_CI_OUT="$OUT" run_j 80_authenticated_idempotency_guard "$HERE" 80_authenticated_idempotency_guard.mjs; fi
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 83_inspection_appointment_integrity "*) true;; *) false;; esac; then KAYARD_CI_OUT="$OUT" run_j 83_inspection_appointment_integrity "$HERE" 83_inspection_appointment_integrity.mjs; fi
# Actual dealer inventory capacity, page-scoped bulk and truthful marketing workflows.
if [ "${KAYARD_CI_BROWSER:-0}" = 1 ] && { [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 81_inventory_marketing_browser "*) true;; *) false;; esac; }; then JOURNEY_TIMEOUT=600 KAYARD_CI_OUT="$OUT" run_j 81_inventory_marketing_browser "$HERE" 81_inventory_marketing_browser.mjs; fi
# Auction dual-control contract. All fixture changes are rolled back by the SQL.
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 82_auction_dual_control "*) true;; *) false;; esac; then
  $P -d "$DB" -f "$HERE/82_auction_dual_control.sql" >"$OUT/82_auction_dual_control.log" 2>&1
  rc=$?; echo "82_auction_dual_control exit=$rc" | tee -a "$OUT/summary.txt"; [ "$rc" = 0 ] || RC=1
fi
# Public interest is a narrowly reviewed write-route exception; certify its actual guest/lead boundaries, not just the static allowlist.
if [ -z "${ONLY_JOURNEYS:-}" ] || case " $ONLY_JOURNEYS " in *" 84_listing_interest_authorization "*) true;; *) false;; esac; then KAYARD_CI_OUT="$OUT" run_j 84_listing_interest_authorization "$HERE" 84_listing_interest_authorization.mjs; fi
# MUST run last: it drops the objects that are absent on the hosted project (a hosted-shaped schema) and then drives the whole owner lifecycle.
[ -n "${ONLY_JOURNEYS:-}" ] || run_j 08_personal_listing_hosted_schema "$HERE" 08_personal_listing_hosted_schema.mjs
echo "overall=$([ $RC = 0 ] && [ $FAILED_MIG = 0 ] && echo PASS || echo FAIL)" | tee -a "$OUT/summary.txt"
[ $RC = 0 ] && [ $FAILED_MIG = 0 ]
