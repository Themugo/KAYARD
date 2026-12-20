# R17 Release Runbook (review only — nothing here has been executed against hosted or production)

1. Provide Git evidence (doc 00) and confirm R16 → R16B are merged on `main`.
2. Create a branch from up-to-date `main`; extract the R17 ZIP over it; review `git diff` against doc 12.
3. Run: `npx tsc --noEmit`, `npm test`, `npm run build`, backend `npm run test:node`, backend Vitest, Jest per directory.
4. Merge to `main` (Stage A). No deployment.
5. Owner: snapshot hosted → written approval → restored-copy rehearsal (`ci/db-journeys/r17_snapshot_rehearsal.sh` against the COPY) → function diff review (doc 01) → backfill dry run (doc 03). Stage B.
6. Stage C only after B passes and a fresh backup exists. Apply the migration chain in order; run the post-deploy checks in doc 11. Rollback scripts in `supabase/rollback/` need `kayard.allow_data_loss='on'` and are manual.
7. Approve legacy/new professionals through the admin queue before expecting any assignment to succeed.
