#!/bin/bash
# KAYARD KE launch gate. Runs EVERY live journey + DB audits against the DISPOSABLE stack (never hosted, never a production connection string).
# Prereq: /home/claude/pgstart.sh + stack.sh equivalent running (PG on 127.0.0.1:54329 DB core_e, API on :5055). See docs/launch/RUNBOOK-20261207.md.
# Usage: bash tests/journeys/launchCheck.sh   -> exit 0 only when every suite reports failed=0 and the RLS audits report 0 exploitable.
cd "$(dirname "$0")" || exit 2
case "${JOURNEY_BASE:-http://localhost:5055}" in *kayard.co.ke*|*onrender.com*|*supabase*) echo "REFUSING: JOURNEY_BASE points at a hosted environment"; exit 2;; esac
# Per-IP limiters (auth refresh, global) are Redis-backed; a previous run from this IP can exhaust them. Disposable local Redis only.
command -v redis-cli >/dev/null && redis-cli -h 127.0.0.1 -p "${REDIS_PORT:-6379}" flushall >/dev/null 2>&1
fail=0; total=0
for j in registrationMatrix accountEnforcement coreJourney coreOperations adminGovernance ownershipTransfer adManager featuredVehicles publicSurface idorBuyerSide getSweep roleMatrix; do
  [ -f "$j.live.mjs" ] || continue
  out=$(timeout 300 node "$j.live.mjs" 2>&1); line=$(echo "$out" | grep -E "^SUMMARY" | tail -1)
  total=$((total+1)); echo "$j: ${line:-NO SUMMARY (crashed?)}"
  echo "$line" | grep -q "failed=0" || { fail=$((fail+1)); echo "$out" | grep -E "^FAIL" | head -5; }
done
r=$(bash rlsAudit.sh 2>&1); echo "rlsAudit: $(echo "$r" | grep -c '^PASS') pass, $(echo "$r" | grep -c '^FAIL') fail"; echo "$r" | grep -q '^FAIL' && fail=$((fail+1))
w=$(bash rlsWriteAudit.sh 2>&1 | grep SUMMARY); echo "rlsWriteAudit: $w"; echo "$w" | grep -q "exploitable=0" || fail=$((fail+1))
echo "LAUNCH-CHECK suites=$total failures=$fail"; exit $((fail>0))
