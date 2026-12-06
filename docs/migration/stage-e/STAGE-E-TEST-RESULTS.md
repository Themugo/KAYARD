# STAGE E — Test Results

Stage E, 2026-12-06. Scope: local implementation and disposable-database certification only. Hosted Supabase was not written to. Nothing staged, committed, pushed or deployed.

All run on local disposable PostgreSQL 16.15 only (no production connection).
| Suite | Result |
|---|---|
| E1/E2 `e12_test.sql` | 51 PASS, 0 FAIL |
| E1/E2 concurrency `e12_conc.sh` | 8 PASS + 1 INFO |
| Subscription `e4_sub_test.sql` + concurrency | 15 PASS + PASS |
| Service-job refund `e4_sj_test.sql` | 17 PASS |
| Report download `e4_rd_test.sql` (stub tables) | 12 PASS |
| Identity `e3_id_test.sql` + concurrency | 21 PASS + PASS |
| Stage 5B owner `own_retest.sql` | 27 PASS, 0 FAIL |
| Chat outbox D3 re-run / extended | 15/15; 5/5 PASS |
Raw outputs in `supabase/stage-e/tests/*_results.txt`. Placeholder tests ID-16/ID-18 were removed as dishonest and replaced.
NOT RUN: backend/frontend tests, browser tests, hosted comparison, full replay, RLS audit.
