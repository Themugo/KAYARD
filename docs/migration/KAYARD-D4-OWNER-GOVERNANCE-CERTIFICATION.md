# KAYARD D4 — Owner Governance (Stage 5B) Certification
Status: review and disposable rehearsal only. Nothing applied to hosted. Hosted has none of the eight `kayad_owner_*` functions (verified read-only via pg_proc).

## Scope
accept_invitation_atomic, bootstrap_close, issue_invitation, log_event, resend_invitation, revoke_invitation, revoke_membership_atomic, snapshot. Sole caller: `backend/services/ownerGovernance.service.js` (+ ownerMfa, ownerRegistry for log_event/snapshot). All run via service role.

## Findings (line-by-line review of candidate SQL)
- Authority: every write path checks `kayad_owner_usable(p_actor)` in-body; non-owners denied and denial logged (OW10, OW16, OW26 PASS).
- First-owner seeding: bootstrap invitation allowed only while bootstrap open and no actor; closes only when a usable owner exists (OW1, OW11, OW12 PASS). Recovery refused while a usable owner exists (OW13 PASS).
- Identity verification: password required on accept; token single-use; existing verified account requires sign-in, token alone refused (OW5, OW8, OW18 PASS). Unverified squatter rows are taken over with credentials replaced and token_version bumped (OW20 PASS).
- Role escalation: accepting an invitation creates owner *membership* only; user role stays `user` (OW9 PASS).
- Audit: events table immutable against UPDATE/DELETE/TRUNCATE (OW23-25 PASS).
- Privileges: anon/authenticated cannot execute write path; helpers not granted to service_role; tables have no client grants (OW27-29 PASS).
- search_path/SECURITY DEFINER: all definer functions pin search_path (source review). Advisory lock 727001 serialises owner mutations.
- Environment fallback: `ownerRegistry.service.js` has legacy (env) / database / error modes. Creating the first `kayad_owner_snapshot` flips to database mode and locks env owners out until memberships exist. **This is the main operational risk.**
- Side effects inside candidate: `NOTIFY pgrst` and `communication_event_controls` inserts (bundle with caution).

## Defects / open items
- OW15 FAIL (second owner accepting with a brand-new account): NOT diagnosed; may be a fixture issue. Treated as **unresolved failure**; must be re-run before certification.
- Supabase-hosted admin tables are absent from migrations (see admin matrix).

## Three-migration split
Rehearsed on disposable PG16 (split1/2/3). Safe ONLY in this order: (1) schema + tables + helpers, (2) functions incl. seeding the first owner membership, (3) `kayad_owner_snapshot` / mode flip last. Original order (snapshot before memberships) locks out env owners. Rollback of each part rehearsed. Verdict: split is safe in the corrected order; **not certified overall** until OW15 is resolved. Not applied.
