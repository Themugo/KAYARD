# Personal dashboard polish (2026-12-17)
Scope: personal dashboard (Overview) only. Local change; nothing committed or deployed. Visuals use SYNTHETIC mocked data (`ci/image-visual/capture-dashboard.mjs`).

## Audit findings (from owner phone screenshots + code)
1. Banner used ~1000px of the first phone screen: five equal-weight buttons (Refresh, Sell, Browse, Sign out, Compact view) wrapped over 3 rows; the intro sentence duplicated the "one personal account" pill.
2. Breadcrumb truncated the current section ("Overvie…") because "Personal Account" never shrank.
3. Vehicle facts truncated mid-list ("Diesel · …").
4. No action-first prompts: unverified phone, waiting enquiries, open deals were only visible as numbers.
5. Quick actions: 7 stacked rows on phone; "Saved vehicles" duplicated the stat card and the Buying tile; Seller enquiries and Messages shared one icon.
6. Trust card showed "Not verified" with no direct action.

## Changes
- Banner: two primary actions (Sell a vehicle, Browse vehicles) on one row; Refresh / Compact view / Sign out demoted to a quiet utility row (all kept, sign-out still confirms). Short intro on phones.
- Breadcrumb: parent crumb truncates first; the current section stays fully visible.
- Overview: "Needs your attention" panel built only from confirmed data (waiting enquiries, open deals, unverified email/phone); hidden when nothing to do; never shown for loading/unavailable sources.
- Vehicle facts wrap to two lines; quick actions two-column on phones, descriptions hidden on phones, duplicate removed, distinct Messages icon; phone row has Verify/Add link.

## Verification
tsc clean; frontend suite 263 files / 2335 tests pass (3 new tests for the attention panel); dark-theme layer regenerated; dashboard validators pass except pre-existing personal-dashboard-coherence-03c (stale role-gate assertions, unchanged). Chromium at 360/390/768/1280: no horizontal overflow.

## Not done / not verified
Dealer dashboard and Admin console were NOT visually audited or changed (need their own mocked sessions and owner priorities). Real API data and real phones not tested; "Unavailable" tiles in screenshots are artefacts of the mock.
