# KAYARD Stage D3 — Financial Defect Register (2026-12-06)

Scope: the ten D1 money functions plus the hosted-only functions reviewed in D3. Sources are the exact preserved bodies (md5-verified). Nothing was changed on hosted. **No corrective SQL is provided here. These are proposals for owner decision, not migrations.**

**Hosted exposure today (read-only counts):** `escrows` 0 rows, `ledger_entries` 0, `payments` 0, `purchase_outcomes` 0, all four ledger accounts at balance 0. Every defect below is therefore *latent*: no hosted money has been mis-recorded. Each becomes live when the first transaction occurs.

Evidence labels: **TESTED** = reproduced on a disposable database in D2 or D3; **SOURCE** = read from the exact body, not executed.

## Requested defect groups

### DEF-01 `kayad_verify_escrow_funding_atomic` (hosted `b4236d7f…`) — TESTED (D2-NEW-1/2)
- **Evidence:** the body sets `escrows.updated_at`. Hosted `escrows` has only `"updatedAt"`, so every call fails with "column does not exist". There is no role check on the actor, a duplicate funding reference is accepted, and no ledger entry is posted.
- **Reproduce:** on rehearsal_e (hosted bodies installed), create an escrow in `pending`, then call the function. Expected: funded plus a ledger credit. Actual: SQL error (column), and even with the column fixed no ledger posting.
- **Exposure:** funding can never be recorded through this function. If an alternate path funds escrows without the ledger, funds are held with no ledger record.
- **Authorization:** service-role only by ACL; no in-body actor check, so any service-role caller can mark any escrow funded.
- **Data affected:** none today (0 escrows).
- **Proposed correction (for decision):** use `"updatedAt"`, require an authorised actor, enforce unique funding reference, post debit cash / credit escrow payable atomically in the same transaction.
- **Regression tests:** funding success + ledger rows; duplicate reference rejected; wrong actor rejected; replay idempotent; forced failure after posting rolls back both.
- **Rollback:** function replacement is reversible from the preserved hosted body.

### DEF-02 `kayad_transition_escrow_atomic` (`01d0ba00…`) — TESTED (D2-NEW-3/4)
- Release and refund transitions post **no ledger entries**. Commission is `ROUND(amount*rate)` (whole currency units, so cents are lost). If `p_actor_id` is NULL and the role is buyer or seller, the identity check is skipped (E6b confirmed).
- **Exposure:** released escrow produces no payable/commission record; commission off by up to 0.5 KES per release; unauthenticated-actor path lets a service-role caller act as buyer/seller.
- **Proposed correction:** two-decimal rounding, mandatory actor id, ledger postings per transition. **Tests:** ledger rows per transition; commission 2dp; NULL actor rejected. **Rollback:** preserved hosted body.

### DEF-03 `kayad_resolve_dispute_atomic` (`3010eae7…`) — TESTED (D2-NEW-5/6)
- The role gate passes for a non-existent actor id (NULL role); the call was stopped only by the `ledger_entries.user_id` foreign key (E6a confirmed). `partial_refund` posts the buyer share to the ledger but creates **no refund record** (E3f).
- Concurrency: 4 parallel resolves produced 1 success (TESTED).
- **Exposure:** ledger shows a refund with no refund row, so reconciliation between refunds and ledger breaks. **Correction:** resolve actor from `users`, fail if missing; insert refund row in the same transaction. **Tests:** actor missing → rejected; partial refund → refund row + ledger agree.

### DEF-04 `kayad_mark_dealer_payout_atomic` (`2a7a26ea…`) — TESTED (D2-NEW-7)
- No in-body authorization (relies only on ACL); search_path `public` without `pg_temp`. Four concurrent "paid" calls produced one ledger posting (idempotent). **Exposure:** any service-role caller can mark any dealer payout paid. **Correction:** require authorised approver identity in the body, add `pg_temp` to search_path.

### DEF-05 hosted bid settlement `kayad_settle_bid_payment_atomic` — TESTED (primitive behaviour) / SOURCE
- It credits account **1100**, which does not exist on hosted (only 1000/4000/5000/5100). The ledger primitive raises on a missing account, so the first bid settlement on hosted will fail and roll back. **Exposure:** auction settlement is blocked, not mis-posted. **Correction depends on the ledger model decision** (see the ledger proposal): add account 1100 or repoint.

### DEF-06 `kayad_transition_purchase_outcome_atomic` (`308918ea…`) — SOURCE + ACL
- SECURITY DEFINER with ACL `{=X/postgres,…,service_role=X/postgres}`, so anon and authenticated can execute it, and the body has no caller authorization. Any anonymous API caller can attempt outcome transitions. `purchase_outcomes` is empty on hosted. **Correction:** Gate 1 (revoke from PUBLIC/anon/authenticated). Owner approval still pending. In D3 the function bodies were not executed with a hostile anonymous role; the exposure is read from the ACL and body.

## Additional defects found in D3

| ID | Function | Finding | Evidence |
|---|---|---|---|
| DEF-D3-04 | kayad_admin_execute_identity_action | An admin with users.manage can ban or suspend a superadmin target; only self-disable and last-superadmin demotion are guarded. | SOURCE |
| DEF-D3-05 | kayad_admin_get_control_plane | Aggregate with an extra ungrouped `ORDER BY` raises 42803 on every call. | Construct reproduced on disposable PG16 |
| DEF-D3-06 | kayad_admin_set_control_state | `payments_paused`/`payouts_paused` are not read by the money functions reviewed; the kill switch must be enforced in the backend or it has no effect on these RPCs. | SOURCE |
| DEF-D3-07 | kayad_admin_resolve_inspection_dispute_atomic | Refund bound is `total_price`; cumulative-refund protection is delegated to `kayad_process_inspection_refund_atomic` and was not re-verified. | SOURCE |
| DEF-D3-08 | kayad_admin_resolve_service_job_dispute_atomic | `uphold_customer` sets job `refunded` with no refund or ledger entry. | SOURCE |
| DEF-D3-09 | kayad_create_private_listing_atomic | Payload can set `approved` (default true), `status`, `is_promoted`, `trust_score`, bid fields. Same class as the create_dealer_listing risk noted in D2. | SOURCE |
| DEF-D3-10 | kayad_purchase_inspection_report_download | Posts cash received on caller assertion; payment is not verified in the function. | SOURCE |
| DEF-D3-11 | kayad_process_inspection_payment_atomic (hosted) | See review below. | SOURCE |

## Completed review: `kayad_process_inspection_payment_atomic` (previously incomplete)
Hosted body (`2f753aa0…`, 34 lines) versus the local latest version (132 lines; the diffs are in the D2 `diffs/` folder). Hosted behaviour:
- Gross is `greatest(round(total_price,2), 2500)`, and the booking `total_price` is overwritten with that value. A booking priced below 2,500 is silently repriced upward.
- Commission uses the provider's `commission_rate` with no upper bound check (rate above 100 gives a negative provider amount, which the ledger primitive then rejects).
- In `platform_collect` mode it posts provider share (1000→5100) and commission (1000→4000), summing to gross. Balanced and idempotent by reference.
- In `direct_provider` mode **no ledger entry** is posted; only a `financial_workflow_events` row records the amount.
- The function never checks the amount actually received and has no check on booking status (a cancelled booking can be paid).
- **Local version differs materially (132 lines), so the hosted function is an older implementation.** Replacing hosted with local would change behaviour and needs its own review. Not done in D3.

## Not-a-defect confirmations
Dispute resolution concurrency (1 of 4 succeed) and payout posting idempotency (1 posting of 4) behave correctly (TESTED in D2).
