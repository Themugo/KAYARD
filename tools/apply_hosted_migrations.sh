#!/usr/bin/env bash
# Ordered, gated application of the reviewed hosted plan (docs/database-remediation/HOSTED-APPLY-PLAN-20261222.csv).
# NOT `supabase db push`. One migration at a time, each in its own transaction, stops at the first failure, never prints the connection string.
#
#   HOSTED_DATABASE_URL='postgresql://...' tools/apply_hosted_migrations.sh                      # dry run (default): prints what would happen
#   ... tools/apply_hosted_migrations.sh --apply --approved --backup-confirmed [--through 20261215100000] [--include-review]
#
# --approved          you (the owner) approved applying migrations to production
# --backup-confirmed  a Supabase backup / PITR restore point exists from today
# --include-review    also apply rows marked apply_after_review (only after the rehearsal passed)
# --through <prefix>  stop after the migration with this version prefix (apply in stages; the rename 20261220120000 must come BEFORE the new backend is deployed)
set -euo pipefail
cd "$(dirname "$0")/.."
PLAN=docs/database-remediation/HOSTED-APPLY-PLAN-20261222.csv
APPLY=0; APPROVED=0; BACKUP=0; REVIEW=0; THROUGH=""
while [ $# -gt 0 ]; do case "$1" in
  --apply) APPLY=1;; --approved) APPROVED=1;; --backup-confirmed) BACKUP=1;; --include-review) REVIEW=1;;
  --through) THROUGH="$2"; shift;; *) echo "unknown arg $1" >&2; exit 2;; esac; shift; done
if [ "$APPLY" = 1 ]; then
  [ "$APPROVED" = 1 ] && [ "$BACKUP" = 1 ] || { echo "Refusing: --apply needs --approved and --backup-confirmed" >&2; exit 3; }
  [ -n "${HOSTED_DATABASE_URL:-}" ] || { echo "HOSTED_DATABASE_URL is not set" >&2; exit 3; }
fi
psqlq() { psql "$HOSTED_DATABASE_URL" -X -q -v ON_ERROR_STOP=1 "$@"; }
tail -n +2 "$PLAN" | while IFS=, read -r mig action reason; do
  ver="${mig%%_*}"; name="${mig#*_}"
  case "$action" in
    mark_applied) echo "MARK   $mig"; [ "$APPLY" = 1 ] && psqlq -c "insert into supabase_migrations.schema_migrations(version,name) select '$ver','$name' where not exists (select 1 from supabase_migrations.schema_migrations where version='$ver' or name='$name' or name='$mig')";;
    apply|apply_after_review)
      if [ "$action" = apply_after_review ] && [ "$REVIEW" = 0 ]; then echo "SKIP   $mig (needs review / --include-review)"; else
        echo "APPLY  $mig"
        if [ "$APPLY" = 1 ]; then psqlq -1 -f "supabase/migrations/$mig.sql"; psqlq -c "insert into supabase_migrations.schema_migrations(version,name) values ('$ver','$name') on conflict do nothing"; fi
      fi;;
  esac
  [ -n "$THROUGH" ] && [ "$ver" = "$THROUGH" ] && { echo "Stopped after $THROUGH"; break; }
done
[ "$APPLY" = 1 ] || echo "(dry run - nothing was changed)"
