# Dealer Application Lifecycle (Phase B, PROPOSED; builds on local governance E1)

## States
Registration (application) lifecycle: `draft`, `pending_review`, `correction_required`, `approved`, `rejected`, `withdrawn`, `superseded`. Local E1 already has draft/pending_review/correction_required/approved/rejected/reset_for_reapplication; **add `withdrawn` and `superseded`; map `reset_for_reapplication` to a `withdrawn` + new `draft` pair** (decision P-3).
Access lifecycle (separate, `account_status_events`): active, suspended, banned, deactivated. Deletion lifecycle: requested, pending_approval, anonymised, permanently_deleted.
`users.status`, `dealers.approved`, `dealer_verifications.verification_status` become **derived** values written only by `gov__sync_legacy`.

## Transitions (actor, guard)
| From | To | Actor | Guard |
|---|---|---|---|
| (none) | draft | owner (or registration) | one open application per business (DB partial unique index) |
| draft | pending_review | owner | required profile items for the active policy version present; email verified |
| pending_review | correction_required | reviewer | structured reason code + explanation; names the missing items |
| correction_required | pending_review | owner | creates a **new revision**; previous revision marked `superseded` in the same transaction |
| pending_review | approved / rejected | reviewer with `dealer.verification.decide` | row-locked, status must still be pending_review; blockers re-assessed server-side |
| draft/pending_review/correction_required | withdrawn | **owner only** | owner session, optional reason |
| rejected/withdrawn | draft (new application) | **owner only** | eligibility; prior attempt linked by `prior_attempt_id`, never overwritten |
| any open | superseded | system | only by a newer revision of the same business |

## Invariants (to be proven by tests)
1. At most one open application per business (partial unique index, not application code).
2. Approve vs withdraw race: exactly one wins; loser gets 409 with the current state.
3. Every transition writes an immutable event and an audit row in the same transaction (or an outbox row committed with it).
4. A draft is never actionable: no approve control, and the server returns 409 `APPLICATION_NOT_SUBMITTED`.
5. Reviewer sees the latest revision; earlier revisions are read-only history.
6. Admins cannot withdraw, reset, resubmit, or delete on the owner's behalf; they can only request corrections.

## Duplicates
Match on exact normalised email, phone, business name plus owner; **flag, never auto-merge**. Phone: flag only until policy P-2 is decided (default proposal: flag, not block, because families and staff legitimately share a phone). F1 already surfaces `possibleDuplicateAccounts`.

## Backfill defect to fix first (local only)
E1 backfill mapped every pending dealer to `pending_review`; those who never submitted must be `draft` (38 vs 11 submitted locally). Correction migration plus rollback is the first Phase C item.
