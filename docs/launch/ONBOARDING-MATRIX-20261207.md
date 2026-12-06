# Onboarding & account-type matrix (launch audit 2026-12-06)

Only two public business models exist: **dealership/garage-type business** and **personal**. Personal accounts are free. Business accounts get one initial approval. Legacy role `individual_seller` is accepted at the API and normalised to an ordinary personal `user`.

| Account type | Entry | Approval | Proven (tier) | Notes |
|---|---|---|---|---|
| Personal buyer/seller | `/register` → `POST /api/v1/auth/register` | none (status `approved`, role `user`) | LOCAL-LIVE `registrationMatrix` M1-01…05, 79/79; BROWSER `registration.e2e` | phone normalised `2547XXXXXXXX`, optional; duplicate email refused with no second row; name trimmed, email lower-cased |
| Business (dealership) | register as dealer → one onboarding application | **one initial admin approval**; admin may request more info, reject with reason, suspend/reinstate | LOCAL-LIVE M3-01…06, `adminGovernance` 37/37; BROWSER `applications.e2e` | pending dealer can read own status, cannot self-approve (RLS R6/R7), exactly one unapproved `dealers` row |
| Business (garage / inspection provider) | provider registration (`/api/v1/phase22/providers/register`) | same admin application queue | LOCAL-LIVE `coreJourney`, BROWSER `core.e2e` 58/58 | |
| Staff (moderator, ad_manager, marketing, escrow_officer, technical_support, hr, accounts, ghost_checker) | created by admin/superadmin only | n/a | LOCAL-LIVE `roleMatrix` (44 admin GETs × 14 roles) | no self-registration path to staff roles |
| Admin / superadmin | owner bootstrap script | n/a | LOCAL-LIVE `adminGovernance`, `ownershipTransfer` 38/38 | step-up password required for ownership transfer (J9-03) |

## Cross-cutting onboarding guarantees (all LOCAL-LIVE)
* Idempotent: 2 or 5 simultaneous submits → exactly one account, never a 5xx (M2).
* Undeliverable e-mail address never loses the account (M8-01) and resend answers identically for known/unknown addresses (no account enumeration, M8-02/03).
* Business registration requires sign-in (M5-05).
* Banned/suspended accounts: login, refresh and API refused (`accountEnforcement` 19/19 incl. J11-07).
* Session: httpOnly cookies, CSRF double-submit, refresh works (M*-L3).

## NOT TESTED (hosted)
Real e-mail delivery (Brevo), SMS/WhatsApp (Africa's Talking/Twilio), Cloudinary uploads, real handsets, DNS/SSL, hosted Supabase Auth settings.
