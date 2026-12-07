# Unified Registration Policy Architecture (Phase B, PROPOSED, nothing implemented)

## 1. Principle
One versioned policy document, read by one service, enforced in the backend, summarised in plain language in one admin screen. Registration, verification, publishing, authority and moderation are **five independent axes**. No axis can bypass a mandatory backend authorisation check.

## 2. Storage
Keep `system_settings` as the live pointer (compatible with today's readers) and add history:

`policy_versions(id, policy_key, version int, status draft|active|superseded, document jsonb, change_reason text, previous_version int, impact_summary jsonb, effective_at timestamptz, created_by, created_at, activated_by, activated_at)`; unique `(policy_key, version)`; partial unique index one `active` per key. Activation is one SQL function: lock the active row, mark it superseded, activate the new one, update the `system_settings` mirror, write the audit row, in one transaction. Rollback = activate a new version whose document equals an earlier one (history is never edited). Applications record the `policy_version` in force at submission.

## 3. Policy document (v3, supersedes schema v2)
```
registration: { preset: open | approval_required | paused,
                byCategory: { personal, dealer, garage, inspector, mechanic: open|approval_required|paused|inherit } }
verification: { profiles: { dealer: {...}, garage: {...}, ... }, launchRelaxation: { active, until } }
publishing:   { dealer: { draftInventory: allow, publish: after_registration | after_verification_submitted | after_approval,
                          auctions: after_approval, finance: after_approval } }
authority:    { grants: { "dealer.verification.decide": [roles], "listing.moderate": [roles] } }
listingModeration: { newListings: auto_publish, postPublication: flag_and_review }
existingAccounts: { treatment: grandfather | require_on_next_sensitive_action | require_now }
```
A **verification profile item** = `{key, label, instructions, kind: entry|file, appliesAt: registration|profile|publish|auction|finance, required, acceptedFormats, maxSizeKb, expiresAfterDays, newAccountsOnly}`. The five current paperwork items migrate in place (kind `entry`). File upload items are new and need storage design (decision P-5).

## 4. Preset semantics (the owner's single selector)
| Surface | Open registration | Approval required | Paused |
|---|---|---|---|
| New personal account | allowed | allowed (no approval; personal accounts never need it, per existing rule) | blocked |
| New dealer account | allowed, reaches dashboard after email verification | allowed, account created, dashboard shows "awaiting approval" | blocked (clear message) |
| Business profile / draft inventory | allowed | allowed | existing accounts only |
| Verification submission | allowed | allowed | existing applications only |
| Publish | per `publishing.dealer.publish` | per same, default `after_approval` | unchanged for approved accounts |
| Existing accounts and sessions | unaffected | unaffected | **unaffected** (login, dashboard, listings keep working) |
| Existing open applications | continue | continue | can be completed or withdrawn; new submissions are held, not discarded |
Invitation Only stays unavailable (no invitation flow exists for dealers; staff invitations are separate).

## 5. Recommended launch configuration (for approval, not applied)
- registration.preset = `open`; dealer path: email verification then business profile then dashboard.
- Draft inventory: allowed immediately. Publish: `after_approval` (this equals today's enforced behaviour, so no loosening of risk).
- Verification at launch: Government ID + physical address required before publishing; KRA PIN and business registration optional; phone verification required before auctions/finance. (Proposal only; the repo states no launch intent, decision P-4.)
- Authority: owner + Super Admin may decide dealer verification; Administrators read-only until trained (matches the owner's earlier rule that high-risk privileges follow privileged-access governance).
- Existing accounts: grandfather; require on next sensitive action.
- Registration policy is **not** changed at activation time without a recorded owner confirmation and re-authentication.

## 6. Enforcement points (all backend)
`authController.register` (preset), `dealerRoutes /application`, `dealerVerification` middleware (publishing axis), `assessDealerApplication` (profile requirements for the policy version), `requireAdminPermission` (authority), listing create/publish paths. The frontend only renders what `GET /api/policy/effective` returns (per category, per account) including the exact restriction text and the next step.

## 7. Failure behaviour
Row missing: launch defaults. Store unreachable or corrupt: restrictive for new registration and decisions, but **existing logins and read access are never blocked** by a policy error (fixes a risk where `ONBOARDING_POLICY_UNAVAILABLE` blocks dealer registration entirely; existing behaviour is already fail-closed for new dealers only, SRC).

## 8. Compatibility
`system_settings.onboarding_policy` stays readable by v2 code: `dealerOnboardingMode` is derived from the preset (`open`/`approval_required` => `self_onboarding`, `paused` => `closed`) so un-upgraded instances keep working. Rollback script restores the v2 shape from the active version.

## 9. Security implications
Policy publication requires owner permission + recent re-authentication + reason; the document is validated against a strict schema with unknown keys rejected; policy cannot disable email verification, ownership checks, last-Super-Admin protection or audit. Policy changes during an application transition are handled by recording the policy version on the application at submit and evaluating decisions against that version unless the reviewer explicitly re-evaluates.
