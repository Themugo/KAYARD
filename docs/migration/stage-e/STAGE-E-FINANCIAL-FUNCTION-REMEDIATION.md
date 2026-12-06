# STAGE E — Financial Function Remediation (E4)

Stage E, 2026-12-06. Scope: local implementation and disposable-database certification only. Hosted Supabase was not written to. Nothing staged, committed, pushed or deployed.

| Function | Status | Notes |
|---|---|---|
| `kayad_activate_dealer_subscription_atomic` (…120000) | TESTED (15 + concurrency) | Replay-safe; verifies payment in DB (success, same dealer, type package_upgrade, amount); KES only; posts DR1000/CR4100; pause-guarded. Grant (Gate 1b) not issued here. Renewal/expiry NOT STARTED. |
| `kayad_admin_resolve_service_job_dispute_atomic` + refund integrity (…130000) | TESTED (17) | `uphold_customer` creates an approved refund request; job stays `disputed`; `refunded` status needs completed request with ledger txn (trigger). **Refund completion not implemented**: service-job payment model undecided. |
| `kayad_purchase_inspection_report_download` (…140000) | TESTED on stub tables (12) | Requires verified payment, one reference = one download, DR1000/CR5100/CR4000. `payments.type='report_download'` is a placeholder (DEC-B7); fail-closed. |
| Escrow funding/release/refund, dispute, payouts, auction & purchase settlement, inspection payment, wallet/withdrawal, callback inbox | NOT STARTED / BLOCKED (1100 DEC-F1) | Hosted defects reproduced in D4 remain. |
Migrations guarded with `to_regclass` so they no-op on a chain that lacks the hosted-only tables.
