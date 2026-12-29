# Hosted database read-only audit — 2026-12-29

Project: KAYARD KE (`ubvgixwhfybbyjuvxboj`). Read-only queries only (`list_migrations`, `information_schema`, counts). Nothing was applied, altered or deleted. No secrets were read or printed.

## Findings

| # | Finding | Evidence | Effect |
|---|---------|----------|--------|
| H1 | `hero_slides` table absent | `information_schema.tables` | `GET /api/hero` fails (HTTP 500) |
| H2 | `platform_config` has no hero/featured columns | `information_schema.columns` returned 0 rows | Public config hero fields missing; homepage hero admin cannot persist |
| H3 | `public_content_documents` absent | `information_schema.tables` | `/api/public-content/partners` returns 404 `CONTENT_KIND_UNKNOWN` |
| H4 | Migration drift: hosted history has 148 distinct names, repo 262; 155 repo migrations have no hosted counterpart by name | name comparison with version prefixes stripped | Hosted schema is behind the repo |
| H5 | 45 hosted-only history entries (phase*/p0a/*_effect_capture, etc.) with no repo file | same comparison | History was applied outside the repo, so schema parity must be proven, not assumed |
| H6 | Repo foundational migrations appear in hosted history under different version stamps (20260710005000 vs 20260710043200) | list_migrations | Same migrations, double-named; ordering/dup risk if `db push` is ever used |

Relevant unapplied migrations (by name): `hero_premium_media_layout`, `platform_config_hero_vehicle_selection`, `platform_config_hero_presentation_and_card_content`, `hero_commercial_placement`, `hero_visual_marketing_controls`, `home_hero_showcase_pair_and_mobile_composition`, `homepage_partners`, `public_content_documents`, `auto_services_public_content`, `auto_services_two_canonical_models`, `dealer_approval_projection_consistency`, `personal_auction_dual_control`, `unverified_account_lifecycle`, and ~140 others.

## Live catalogue snapshot (counts only)

- cars: 15 rows, 12 not deleted (all `available`), 3 soft-deleted
- featured_vehicle_campaigns: 3 (earlier figure was 2 — to be explained, not changed)
- dealers: 4, users: 9
- Not yet checked: image counts, duplicate Golf photo, per-listing completeness

## Not done / needs approval

Applying any migration, migration-history repair, or reconciliation of H4–H6 requires explicit per-migration approval. Do not run an unrestricted `supabase db push`; the unapplied set includes data-affecting and RLS/grant-changing migrations and must be reviewed one at a time against the hosted schema.
