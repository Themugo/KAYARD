# Slice 5: platform_config vs system_settings duplicate keys (investigation only)

Status: **investigation complete; NO deletion, migration or code change made.** Nothing here touched hosted data beyond read-only SELECTs.

## The six keys

Seeded into `system_settings` by `20260710043248_..._seed_system_settings.sql` and added as columns to `platform_config` by `20260710045300_..._platform_config_admin_fields.sql`.

| Key (system_settings / platform_config) | Hosted system_settings (read-only SELECT) | Hosted platform_config | Diverged? |
|---|---|---|---|
| `platform_name` / `platform_name` | `"KAYARD"` | `'KAYARD '` (trailing space) | **Yes** |
| `allow_guest_browsing` / `allow_guest_browsing` | `true` | `true` | No |
| `require_dealer_approval` / `require_dealer_approval` | `true` | `false` | **Yes** |
| `escrow_release_days` / `escrow_release_days` | `3` | `3` | No |
| `bid_commitment_pct` / `bid_commitment_pct` | `5` | `5` | No |
| `max_listing_images` / `max_listing_images` | `8` | `20` | **Yes** |

`dealer_commission_pct` (5) and `min_bid_increment` (5000) exist only in `system_settings`; they are not duplicates (no `platform_config` column of that name) and were not changed. Both tables' rows were last written 2026-09-08 (seed time).

## Per-key analysis (VERIFIED by repository search; hosted values are VERIFIED read-only)

| Key | Canonical storage today | Read locations | Write locations | API consumers | Background-job consumers | Default |
|---|---|---|---|---|---|---|
| platform_name | `platform_config.platform_name` (`platformName`) | public config allow-list (`/api/admin/public/config`), admin settings GET | Settings > General -> `PUT /admin/config` (validated, max 100 chars) | public config | none found | none in code; row value |
| allow_guest_browsing | `platform_config` | public config allow-list; admin settings | Settings > General -> `PUT /admin/config` | public config | none | column default `true` |
| require_dealer_approval | `platform_config` (`RECORDED_ONLY_SETTINGS`) | admin settings only | `PUT /admin/config` accepts it, but **Settings > General does not send it**; dealer approval is governed by Settings > Onboarding (`system_settings.onboarding_policy`) | none that enforce | none | column default `false` |
| escrow_release_days | `platform_config` (recorded only) | admin settings only | `PUT /admin/config` (range 1-30) | none that enforce; escrow release uses `escrow_configuration` service | none found reading this key | none |
| bid_commitment_pct | `platform_config` (recorded only) | admin settings only | `PUT /admin/config` (0-100) | none that enforce; auction commitment is computed in the auction service | none | none |
| max_listing_images | `platform_config` (`maxListingImages`) | `carController.effectiveMaxListingImages()` (hard ceiling 20), permissions payload to listing forms | `PUT /admin/config` | listing creation and the seller permissions API | none | ceiling 20 when unset |

**No code reads any of the six `system_settings` rows.** The code readers of `system_settings` use other keys only: `system_status`, `branding_logo_assets`, `analytics_settings`, `dealer_paperwork_policy`, `dealer_listing_policy`, `staff_levels`, `onboarding_policy`, `ghostCheckFee`. The six rows are dead seed data. VERIFIED by searching `backend/` and `src/` (excluding tests).

Test/documentation references exist: a preflight read-only script, a migration test (`publicConfigMissingColumns.test.js`) and the two seed migrations.

## Risks if left as is

1. **A future developer or admin tool could read the dead rows and get conflicting values** (`require_dealer_approval=true` and `max_listing_images=8` contradict the live values; the first also contradicts the one-time approval policy).
2. `platform_name` in the dead row still uses the retired spelling `KAYARD`.
3. Settings > General shows recorded-only controls (escrow days, bid commitment, guest browsing, dealer approval) that do not change enforcement. This is already disclosed by the API's `recordedOnly` list; the screen should keep saying so.

## Safe migration strategy (proposal; needs owner approval, NOT executed)

1. Declare `platform_config` the only store for these six settings (documented here; no code change needed because nothing reads the other copy).
2. Keep both stores untouched until the owner approves. Do not delete either source or any key.
3. When approved, in order: (a) add a read-only drift report (a SELECT comparing the six pairs) to the pre-release checklist; (b) mark the six `system_settings` rows deprecated by updating their `description` (a hosted write, so owner approval and a hosted migration window are required); (c) after one full release with zero reads confirmed by the drift report and application logs, remove the six rows in a forward migration with a rollback script that restores them from the values recorded above.
4. Do **not** change escrow, payment, auction commitment or dealer approval behaviour as part of this. If the owner wants those recorded-only controls to take effect, that is a separate, tested change to the owning services.

## Owner decisions required

- Approve `platform_config` as the sole store and the later retirement of the six rows.
- Decide whether the recorded-only controls (escrow release days, bid commitment percentage, guest browsing, dealer approval) should be hidden from Settings > General or wired to enforcement. They are unchanged today.
- `max_listing_images` hosted values differ (8 vs 20); the live cap is the `platform_config` value (20, with a hard ceiling of 20). Confirm 20 is intended.

## Phase B.1 update: consumer evidence (2026-12-16, read-only)
Hosted project `ubvgixwhfybbyjuvxboj`, SELECT only. No value or setting was changed or deleted.

| Key | `system_settings` | `platform_config` | Diverged |
|---|---|---|---|
| platform_name | "KAYARD" | "KAYARD " (trailing space) | yes |
| allow_guest_browsing | true | true | no |
| require_dealer_approval | true | false | yes |
| escrow_release_days | 3 | 3 | no |
| bid_commitment_pct | 5 | "5" (string) | no (type differs) |
| max_listing_images | 8 | 20 | yes |

Only in `system_settings`: `dealer_commission_pct` (5), `min_bid_increment` (5000). Rows seeded 2026-09-08.

**Consumers, by layer**
- *SQL functions:* seven reference these tables (`kayard_transition_escrow_atomic`, `create_private_listing_atomic`, `settle_purchase_payment_atomic`, `grant_dealer_subscription_atomic`, `verify_escrow_funding_atomic`, `escrow_eligibility`, `register_identity_atomic`). They read the keys `dealer_commission`, `escrow_rules`, `packages`, `onboarding_policy`. **None reads any of the six keys** (checked snake_case and camelCase).
- *Triggers:* only `updated_at` triggers. *Views:* none reference either table. *Scheduled jobs:* `cron.job` does not exist on hosted. *RLS:* both tables have RLS on with **no policies and no anon/authenticated grants** (not publicly readable); the repo's first full-schema migration had a `select_system_settings` policy that hosted evidently no longer has.
- *Backend:* no code reads the six `system_settings` rows. From `platform_config`: `platformName`, `allowGuestBrowsing` only via the public-config allow-list and Settings UI; `maxListingImages` via `carController.effectiveMaxListingImages()` (hard ceiling 20); `escrowReleaseDays`, `bidCommitmentPct`, `allowGuestBrowsing`, `requireDealerApproval` are `RECORDED_ONLY_SETTINGS`. Workers (email, fraud, image, notification, seo, sms) do not read them.
- *Frontend / admin / integrations:* the Settings UI reads and writes `platform_config` only.
- Migration `20261121170000` would normalise `platform_name` in both tables; it is **unapplied** on hosted.

**Canonical source:** `platform_config` is the only store with live readers; `system_settings` holds the structured policy objects (`onboarding_policy`, `dealer_commission`, `escrow_rules`, `packages`) that SQL functions do read. The six duplicated keys in `system_settings` are unread.

**Brand and policy implications.** Hosted `platform_name` ("KAYARD" / "KAYARD ") is not shown to the public (brand text is code-fixed as KAYARD.KE; Kayard Motor Hub is the legal entity). Dealer approval follows the permanent one-time initial approval policy via `onboarding_policy`; the diverging `require_dealer_approval` keys are not consulted by anything and must not be read as a recurring-approval switch.

**Recommendation (owner decision D-06/D-12, nothing done):** do not delete; later, by approved migration, retire the unread `system_settings` copies or sync them, choosing `max_listing_images` and `require_dealer_approval` values deliberately.
