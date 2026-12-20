# Prioritized remediation plan (2026-12-15) — release stays **NO-GO**
Risk: C critical · H high · M medium · L low. Owner column = who must act. Nothing below has been done on hosted.

| # | Item | Risk | Depends on | Owner | State |
|---|---|---|---|---|---|
| R-01 | Confirm backup + PITR for project `ubvgixwhfybbyjuvxboj` (retention, last restore test) | C | – | Owner | BLOCKED: no tool here reports it |
| R-02 | Export hosted migration SQL + DDL of 25 functions/7 tables (`supabase/preflight/EXPORT_…`, `CAPTURE_…`) — read-only | C | R-01 not required (read-only) | Owner / approved read-only session | READY |
| R-03 | Commit exported hosted history under `supabase/hosted-provenance/`; write ONE idempotent recovery migration preserving all 32 hosted-only objects; mark the 5 undocumented functions | C | R-02 | Claude (local) after R-02 | BLOCKED on R-02 |
| R-04 | Rehearse full chain on a disposable DB *built from hosted-faithful baseline* (R-03), incl. rollback + re-apply | C | R-03 | Claude (local) | BLOCKED on R-03 |
| R-05 | Supabase **branch** rehearsal (dependency-ordered waves in `DATABASE-RECONCILIATION.md` §C) | C | R-01, R-04, separate owner approval | Owner approves, then Claude | NOT STARTED |
| R-06 | Production migration approval incl. `20261212100000` (DI-01 fix) and `20261215100000` | C | R-05 green | Owner | NOT APPROVED |
| R-07 | Deploy backend fixes (`bids.bid_count`, `paid_at`, analytics upsert, JRN-01 409 mapping, brand strings/references) | H | R-06 for schema parts | Owner | NOT DEPLOYED |
| R-08 | `warningSent` vs `warning_sent`: decide aliasing; dry-run | H | decision | Owner | OPEN (FIN-1) |
| R-09 | Escrow auto-release stays OFF; enable only after verified financial lifecycle tests + explicit authorization | C | R-05, R-06 | Owner | OFF by default (TESTED-LOCAL) |
| R-10 | Account cleanup / payouts stay disabled; review the 3 unverified-account candidates | H | – | Owner | DISABLED |
| R-11 | GitHub: environments `production-database`, `production`, secrets, branch protection, Render paid plan, then a real dry run of the pipeline | H | Owner access | Owner | NOT TESTED in GitHub (do not claim operational) |
| R-12 | Provider certification (Daraja, Brevo, Cloudinary) and `validate:live-runtime` | H | credentials | Owner | BLOCKED |
| R-13 | Verify PostgREST binary authenticity (compare asset digest on the release page or build from source) | M | – | Owner | UNVERIFIED |
| R-14 | Technical `kayard_*`/`X-KAYARD-*` identifier rename — only with a versioned deprecation | L | partners/webhook consumers | Owner | DEFERRED (documented) |
| R-15 | Hosted brand values (`platform_config` etc.): approve retargeted migration `20261121170000` or edit in admin console | M | R-06 | Owner | NOT APPLIED |
| R-16 | `p.status` and `L-mxil8cwl-42703`: need Render/app logs for the failing request | M | logs | Owner | UNVERIFIED |
| R-17 | Reword the "Verification Expired" notice (DI-02) | L | – | Claude | OPEN |
| R-18 | Browser journeys 43/45/48/50 not run by `run.sh` (need a browser harness) and Playwright E2E on staging | M | staging | Claude/Owner | NOT RUN |
