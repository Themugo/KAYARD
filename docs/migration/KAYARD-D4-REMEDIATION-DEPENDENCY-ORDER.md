# KAYARD D4 — Remediation Dependency Order (recommendation only; nothing approved)
1. Owner decisions: ledger model (4 vs 15 accounts, account 5000, 1100 semantics); is_admin policy; baseline capture of hosted admin control plane.
2. Gate 1 (revoke PUBLIC on 4 functions) — independent, rehearsed.
3. Fix activation ON CONFLICT bug + replay-cancel bug, THEN Gate 1b grants (grant first makes a broken activation reachable).
4. Admin hierarchy fix (superadmin target protection, last-superadmin guard, session revocation).
5. Pause enforcement in DB money functions (or documented backend-only enforcement) before enabling money flows.
6. Ledger fixes: report download payment evidence, service-job refund movement, bid settlement 1100, inspection amount check, subscription ledger posting.
7. Stage 5B split in order: schema → functions + first owner → snapshot/mode flip last; resolve OW15 first.
8. Re-run all NOT RUN financial tests; then re-certify.
