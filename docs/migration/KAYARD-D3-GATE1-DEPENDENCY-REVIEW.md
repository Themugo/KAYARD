# KAYARD Stage D3 — Gate 1 Dependency Review (2026-12-06)

**Gate 1 remains UNAPPLIED.** Read-only hosted catalogue queries only.

## Gate 1 scope (unchanged)
`kayad_create_lead_atomic(uuid,uuid,uuid,text,text,numeric)`, `kayad_transition_lead_atomic(uuid,text,uuid)`, `kayad_transition_purchase_outcome_atomic(uuid,text,text,text,text,text,uuid)`, `kayad_listing_manually_sold(uuid)`; proposed action: `REVOKE ALL … FROM PUBLIC, anon, authenticated; GRANT EXECUTE … TO service_role`.

## Hosted ACLs now
- create_lead / transition_lead / listing_manually_sold: SECURITY INVOKER, ACL NULL (implicit PUBLIC execute).
- transition_purchase_outcome: SECURITY DEFINER, ACL `{=X/postgres,postgres=X/postgres,service_role=X/postgres}` (PUBLIC execute, no in-body caller check).

## Dependency findings for `kayad_listing_manually_sold`
| Check | Result |
|---|---|
| Policies (`pg_policies` qual / with_check) | none reference it |
| Views | none |
| Column defaults / generated columns | none found in catalogue scan of `pg_depend` normal dependencies |
| Triggers | Two trigger functions call it: `kayad_escrow_listing_sale_guard` (trigger `trg_escrow_listing_sale_guard` on `escrows`) and `kayad_settlement_listing_sale_guard` (trigger `trg_settlement_listing_sale_guard` on `marketplace_offer_settlements`) |
| Nested callers | The two functions above only (bodies preserved in D3) |
| Backend JS callers (current HEAD, `backend/`) | none found for `kayad_listing_manually_sold` in the targeted file list returned by the HEAD search |

**Why revocation does not break these triggers:** both trigger functions are SECURITY DEFINER owned by `postgres`, so they execute `kayad_listing_manually_sold` with `postgres` privileges, which retains EXECUTE after `REVOKE … FROM PUBLIC, anon, authenticated`. Triggers fire regardless of which client role writes the row. Revocation therefore does not affect legitimate server-side workflows. **Caveat:** this was reasoned from the catalogue and function owner; the revocation was not executed, even on the disposable database, in D3. A disposable-DB confirmation (revoke, then insert an escrow for a manually-sold car as `service_role`) is recommended before applying.

## Other Gate 1 callers
- Leads: `backend/services/leadService.js` (service-role client).
- Purchase outcomes: `backend/utils/atomicTransactions.js`.
Both use the backend service key, which keeps EXECUTE.

## Two further SECURITY DEFINER functions with PUBLIC execute (not in Gate 1)
`kayad_offer_settlement_payment_status`, `kayad_offer_settlement_outcome`, `kayad_offer_settlement_payment_guard`, `sync_dealer_profile_from_user`, `kayad_cars_assign_listing_number` and the two sale guards have ACL NULL. Trigger functions cannot be invoked via RPC, but `kayad_offer_settlement_payment_status` and `kayad_offer_settlement_outcome` have **not** been extracted or classified. Recommend extending Gate 1 review (not applying) to these.

## Recommendation
Gate 1 is **safe to approve as written** for the four functions, subject to one disposable-DB confirmation for the trigger path. `kayad_transition_purchase_outcome_atomic` is the highest-priority item because anonymous callers can reach a SECURITY DEFINER function with no caller check (the table is empty on hosted today). Keep unapplied until the owner authorizes.
