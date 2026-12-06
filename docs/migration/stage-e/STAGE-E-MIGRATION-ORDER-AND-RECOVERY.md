# STAGE E — Migration Order and Recovery

Stage E, 2026-12-06. Scope: local implementation and disposable-database certification only. Hosted Supabase was not written to. Nothing staged, committed, pushed or deployed.

Order: 100000 ledger → 110000 controls → 120000 subscription → 130000 service-job refunds → 140000 report download → 150000 identity workflow. Each depends only on earlier ones and on guarded hosted tables.
Replayed twice on disposable clones with no error; duplicate account codes 0.
Recovery: migrations are additive (new tables/functions, CREATE OR REPLACE of three function bodies). Function bodies replaced on hosted must first be captured from the hosted baseline (DEC-M1) so a rollback script can restore them. **Rollback scripts were not written**; ledger tables are immutable by design, so rollback after any posting is not possible without forward corrections.
No blanket `db push`; apply individually only after owner authorization, with a pre-captured baseline.
NOT RUN: full 228-migration replay from empty against current source.
