# Duplicate dealer application — root-cause report (Stage B, read-only)
Evidence labels: **SRC** static code · **LOCAL-LIVE** local API+DB, disposable users · **HOSTED-READ** read-only aggregate SELECTs on the hosted project (no writes, no personal data read) · **UNVERIFIED** not observable. The screenshot you referred to was not attached to this message, so the exact rows you saw are UNVERIFIED; the mechanism below is what the evidence supports.

## What the "pending approval" list actually is (SRC)
`AdminSellers.jsx` → `GET /api/admin/users?role=dealer&status=pending` → **one row per `users` account**, not per application or business. So "the same dealer twice" can only mean **two dealer accounts for one real dealer**.

## Root cause
1. **No identity-level duplicate guard.** Registration blocks only an *identical normalised company name* (`COMPANY_NAME_TAKEN`) and duplicate email. Same person + same phone + a slightly different company name creates a second dealer account. LOCAL-LIVE: same phone, names `Dup Motors` → 201; exact same name → 409; case/space variant → 409; `Dup Motors Ltd` → **201** (second pending dealer account for the same person).
2. **The database guard is conditional and absent on hosted.** Migration `20261112090000` creates `dealers_business_name_unique` only if no duplicates exist. HOSTED-READ: that index, its conflict view and `uq_dealers_user_canonical` are **absent**; `dealer_verifications` unique-per-user **is present**. Local has all three.
3. **Hosted shows the pattern.** HOSTED-READ: 3 dealer accounts, 2 pending; the two pending accounts **share one phone and one account name**, and **neither has a submitted verification**. 4 `dealers` rows vs 3 dealer users (one `dealers` row belongs to a non-dealer user — orphan).
4. **Hosted is far behind the repo.** HOSTED-READ: latest applied migration version `20260922060457`; 123 repo migration files sort after it; `registration_applications` does not exist on hosted. Anything below that depends on newer migrations is NOT in force there.
5. **Applications are not versioned.** One `dealer_verifications` row per user, overwritten in place on resubmission (SRC `submitVerification`); history lives only in audit logs. No `withdrawn`/`superseded` concept exists.

## `DEALER_VERIFICATION_NOT_SUBMITTED` (SRC + HOSTED-READ)
Raised in `dealerApproval.service.js` (`assessDealerApplication`, lines ~80/85, and reject at ~216) when a pending dealer has **no `dealer_verifications` row, or a row without `submitted_at`**, i.e. the person registered but never submitted the application. HOSTED-READ: **both** pending dealers are in this state. The 409 is correct backend enforcement; the defect is that such accounts appear in the review queue at all (they are `draft`, not awaiting review) and the UI surfaces a raw code.
Related: my governance E1 backfill (local only) mapped every `users.status='pending'` dealer to `registration_applications.state='pending_review'` (local: 38 pending_review vs 11 submitted verifications). Never-submitted dealers must be `draft`. **Defect in my E1 backfill logic; to be corrected in the next slice before any hosted use.**

## Other findings (SRC)
- `DELETE /api/admin/users/:id` (superadmin) exists and can hard-delete a user after a retention check — conflicts with the rule "no admin Delete Account". No owner-initiated deletion/withdraw/reset endpoint exists.
- `POST /api/verification/submit` overwrites; no supersession, no concurrency lock beyond the per-user unique row.
- Admin decisions go through `/api/verification/admin/:id/{approve,reject,request-info,suspend,reinstate}`; `request-info` exists (`info_requested_*` columns) but does not move the application to an explicit correction state with sections/documents.
## Not reproduced / unverified
Concurrent-submission races (to be tested in E-slices), duplicate notifications, audit-write failure behaviour, hosted `users`/`dealers` content beyond the aggregates above.
