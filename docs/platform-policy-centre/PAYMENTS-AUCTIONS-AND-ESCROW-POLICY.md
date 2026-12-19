# Payments, auctions and escrow policy (stage 2)

## Escrow release period (owner decision 1) — implemented
- Single resolver: `services/escrowReleasePolicy.service.js` (pure rules in `utils/escrowReleaseTerms.js`).
- Authority: persisted `platform_config.escrow_rules.releaseDays` (integer 1..90) -> `ESCROW_AUTO_RELEASE_DAYS` (fallback only when no valid persisted value) -> 3.
- **Release period: 1 day (owner decision 2026-12-18), replacing the earlier 3-day evidence value.** Because the resolver is persisted-first, the hosted row (still `releaseDays: 3`, read-only observation) keeps winning until the owner saves the policy via `PUT /admin/escrow/release-policy`. Nothing was written to the hosted database.
- **Release on buyer confirmation (new switch, default OFF):** when on, an escrow created while it was on is released to the seller as soon as the buyer confirms receipt. It is recorded in that escrow's own `releaseTerms`, so later changes never alter funded escrows; legacy escrows never use it. An admin confirming on the buyer's behalf does not trigger it. If the release step fails, the confirmation stands and the scheduled release covers it. Changes are audited with before/after and a reason.
- Consumers now sharing it: auto-release job (funded escrows judged by `autoReleaseEligibleAt`, else recorded terms, else policy), `GET /escrow/program`, funding instructions (the escrow's own terms), admin `GET/PUT /admin/escrow/release-policy` (permission `configure_escrow`, validated, reason required, audited with before/after).
- Terms are recorded on every new escrow (`release_terms`: days, policy version, source, timestamp) by JS creation paths and by the purchase-settlement SQL. Funding SQL uses the escrow's recorded terms first. A later policy change never rewrites an existing escrow.
- The post-delivery dispute window (3 days after delivery confirmation) is a separate pre-existing rule; it was named (`DELIVERED_DISPUTE_WINDOW_DAYS`) but not changed.
- Auto-release still requires `ESCROW_AUTO_RELEASE_ENABLED=true` (unchanged, opt-in).
- Known divergence: SQL paths cannot read the environment fallback; they use persisted-or-3. They only differ if no valid persisted value exists AND the env var is set to something else. Hosted has a persisted value.
- Admin UI for the policy: **not built** (API only). `AdminEscrowCustody.jsx` is not routed and calls API methods that do not exist.

## Commission — implemented
One calculation: `utils/commission.js` via `services/commission.service.js`, used by escrow creation and reconciliation. A deliberate 0% is honoured (previously silently became 5%). Stored commission is never recomputed; reconciliation judges escrow-backed payments by the commission recorded on the escrow. Gap: payments without an escrow use the rate in force now (no rate-at-time column). The SQL purchase function keeps its own `dealer_commission` read with the same 5% fallback.

## Bid commitment — NOT done
`bidCommitmentPct` is saved but never read; the UI field is locked. A single authoritative source plus per-bid recorded terms still needs design and a migration.

## Providers / webhooks / refunds
Not audited in this stage.
