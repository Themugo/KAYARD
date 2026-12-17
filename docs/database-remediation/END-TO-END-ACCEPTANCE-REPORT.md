# END-TO-END-ACCEPTANCE-REPORT (2026-12-14) — NOT RUN
No staging environment, provider credentials or PostgREST binary available; hosted production must not be used. Matrix A–K (see directive §5) is therefore **NOT TESTED** against real browser+API+DB.
What exists and is ready: `ci/db-journeys/run.sh` (52 journeys, disposable loopback DB). Blocker: needs the `postgrest` binary (download needs owner approval) — local PG16 + redis are present and the 256 migrations replay cleanly.
Next action: owner approves downloading PostgREST v12.x (github.com/PostgREST/postgrest release, ~4 MB) → run `ci/db-journeys/run.sh`; then a Supabase branch for hosted-shaped acceptance.
