# KAYARD D5 — Certification Test Plan
Rule: every test has setup, expected, actual and evidence; untested = NOT RUN. Status column reflects state after D5 (no new tests were executed in D5 except an inspection of OW15's database state).
| ID | Area | Scenario | Expected | Status |
|---|---|---|---|---|
| FIN-01 | Atomicity | Forced failure after each posting step in every money function | no state, no ledger, no audit change | PASS only for report download (D4 H-FF1); others NOT RUN |
| FIN-02 | Idempotency | Replay every money function with same key | same result, no second posting | PASS: report download, inspection payment (D4); subscription replay FAILED (cancels); rest NOT RUN |
| FIN-03 | Balance | After every test, per-txn debit=credit and account equation | zero imbalance | NOT RUN (needs new ledger) |
| FIN-04 | Duplicate callbacks | same provider event twice, out of order, concurrent | one application | NOT RUN |
| FIN-05 | Refund limits | cumulative refund ≤ paid; concurrent refunds | rejects excess | NOT RUN |
| FIN-06 | Reversals | reverse once; reverse twice | second refused | NOT RUN |
| FIN-07 | Concurrency | two releases/refunds/settlements/bids at once | exactly one wins | NOT RUN |
| FIN-08 | Pause | each BLOCK row blocked; callback stored; concurrent pause flip | FIN_PAUSED, no side effects | current-state FAIL (D4 P2b-f); target NOT RUN |
| FIN-09 | Recovery | stuck intent, crash after provider call | reconciled | NOT RUN |
| SEC-01 | Anon/authenticated | RPC attempts on every kayad_* function | permission denied except intended | Gate 1 four functions PASS on disposable (D4); full sweep NOT RUN |
| SEC-02 | Service role | each backend-called function executes | success | Gate 1b 12/13; others NOT RUN |
| SEC-03 | Cross-tenant | dealer A on dealer B; org A on org B | denied | NOT RUN |
| SEC-04 | Role escalation | client-supplied role/approved/status fields | ignored | NOT RUN (DEF-D3-09 listing payload risk open) |
| SEC-05 | Suspended/banned | API, refresh, remembered device, reset | immediate denial | NOT RUN (middleware source-reviewed only) |
| SEC-06 | Superadmin protection | admin vs superadmin; last-superadmin | refused | current-state FAIL (D4 A1/A2); target NOT RUN |
| SEC-07 | RLS | per table policy tests | per policy | NOT RUN (see KAYARD-16) |
| BUS-01..11 | Publishing, offers, auctions, purchases, escrow, disputes, inspections, subscriptions, payouts, report downloads, chat | end-to-end with synthetic fixtures | per workflow | chat functions 15/15 (D3); owner functions rehearsed (D4); all others NOT RUN or BLOCKED (purchase settlement BLOCKED: needs hybrid DB) |
| OPS-01 | Migration replay | full chain from empty | success | partial (D2/D3 rehearsals); on registration-remediated clone NOT RUN |
| OPS-02 | Hosted-schema parity | catalogue diff | zero unexplained diffs | PARTIAL (D1-D3 comparisons) |
| OPS-03 | Function definition and permission parity | md5 + ACL diff | match | PARTIAL (54 preserved, md5-verified) |
| OPS-04 | Backup/restore | restore drill | recovers | NOT RUN |
| OPS-05 | API error rate / alerts | 404 PGRST202 counts, FIN_PAUSED, outbox age | thresholds | NOT RUN (logs observed in D1 only) |
Harness: disposable PG16 scripts in `/home/claude/d3` (os_test, own_test, adm_test, pause_test, out_test, ip_test, h_test, g1_test, g1b_test, chat outbox tests) are the starting fixtures; they must be moved into the repo test tree in Stage E.
