# KAYARD-13 — Owner approval gates

Nothing below has been executed. Each gate needs separate explicit approval.

## Gate 1 (CRITICAL, security): revoke client execute on 4 kayad_* RPCs on hosted
**READY FOR OWNER APPROVAL — NOT APPLIED.** Full package: `gate1/KAYARD-GATE1-APPROVAL-PACKAGE.md` (exact SQL, callers, risks, recovery), original grants: `gate1/KAYARD-GATE1-ORIGINAL-GRANTS-EVIDENCE.md`, read-only verification: `gate1/KAYARD-GATE1-VERIFY-READONLY.sql`.
Supersedes the earlier plan to apply `20261011093000` unchanged (that file also grants service_role on 9 functions = separate Gate 1b).
Related, not requested: Gate 1b (grant service_role on 7 backend-called functions), Gate 1c (default privileges).

## Gate 2: hosted `uq_users_email_normalized`
Pre-check duplicates: `select lower(btrim(email)), count(*) from public.users group by 1 having count(*)>1;` Apply `20260930112000_identity_email_normalization.sql` only if zero rows.

## Gate 3: RPC `individual_seller` retirement
Apply `20261206090000_register_identity_retire_individual_seller.sql`. Rollback: reapply `20261122200000`.

## Gate 4: referral policy (H2)
Credit only after email verification, unique constraint on referee, atomic function. Needs policy decision.

## Gate 5+: pending migrations (105 local files after 20260922), domain/DNS, email sender, deploys
Not prepared for execution until Stage D plan (KAYARD-10) is reviewed.

## Gate 1 pre-check evidence (read-only, 2026-12-06)
- RLS policies referencing `kayad_*`: 0. Public views referencing `kayad_*`: 0.
- Non-trigger `kayad_*` functions in `public`: 88; of these 4 are currently EXECUTE-able by `anon` or `authenticated` (the migration will close all 4).
- Still to do before approval: list the 4 signatures + ACLs (rollback input) and grep the frontend for direct `.rpc('kayad_` calls.
