# 19 — Windows CMD handover

Same safe flow as R14 (branch + PR + Squash and merge; never push to `main`). Use a clean branch from current `main`:
```
cd /d C:\Users\hp\Desktop\KAYARD-KE
git status
git checkout main
git pull
git checkout -b feat/auto-services-two-models
```
(If `git status` shows local changes, stop and paste it.) Extract the ZIP to a temp folder, then:
```
robocopy C:\Users\hp\Desktop\as-extract C:\Users\hp\Desktop\KAYARD-KE /E /XD .git node_modules
git status --short
npm ci
npm run typecheck
npm test
npm run build
git add -A
git commit -m "Auto Services: two canonical business models"
git push -u origin feat/auto-services-two-models
```
Then open the PR link, **Squash and merge**, `git checkout main`, `git pull`.
Local disposable verification (optional, needs Postgres 16, PostgREST, Redis): `bash ci/db-journeys/run.sh` with a `kayard_*` database. Do NOT apply `supabase/migrations/20261129140000_auto_services_two_canonical_models.sql` to the hosted project until the migration rehearsal (R14 doc 09) passes and you approve the window.
