# KAYARD.KE — Brand and Legal Identity (central reference)

| Role | Name | Use it for |
|---|---|---|
| Marketplace / product brand | **KAYARD.KE** | navigation, page titles, SEO/OG metadata, logo text, notifications, marketplace e-mail/SMS, customer-facing references |
| Registered business / legal entity | **Kayard Motor Hub** | Terms, Privacy (data controller), copyright line, invoices/receipts/PDF footers, contracts, registration details, structured-data `legalName` |
| Canonical domain | kayard.co.ke | (`kayad.space` is the retired domain) |

## Rules
1. Never write **KAYARD**, **KAYARD.KE**, "KAYARD KE" (spaced) or "KAYARD MOTOR HUB" (upper case) in customer-facing text. The spaced form was the previous display form and was retired on 2026-12-15 by owner directive.
2. Never invent a legal suffix ("Ltd", "Limited"): the registered name is exactly **Kayard Motor Hub**.
3. Do not replace Kayard Motor Hub with the brand in legal/regulatory contexts, and do not use the legal name as the marketing brand.
4. Source of truth in code: `src/config/brand.ts` (`BRAND_NAME`, `LEGAL_ENTITY_NAME`) and `backend/config/brand.js`. Stored admin values are repaired by `normalizeBrandName` (`src/context/BrandingContext.tsx`).
5. Gate: `node scripts/validate-brand-identity.mjs` (scans customer-facing source; fails on the misspelling, the spaced/upper-case forms, an invented suffix, or a Terms/Privacy page that does not name Kayard Motor Hub). Older gates `validate-kayard-brand-*` were updated to the same rule.

## What was changed on 2026-12-15 (each occurrence judged by context, not blind-replaced)
* Brand display "KAYARD KE" → "KAYARD.KE" in 250 non-test source files (UI, SEO, e-mail/PDF copy, site-design defaults), `index.html`, manifest; tests/validators that asserted the old string were updated to the new rule (no assertion removed).
* Legal contexts: "KAYARD MOTOR HUB" → "Kayard Motor Hub" (Terms, Privacy, footer copyright, branding admin placeholder, site-design default). PDF footer "© KAYARD KE Ltd." (an invented suffix) → "© Kayard Motor Hub — operator of KAYARD.KE".
* JSON-LD Organization: invented `alternateName` values ("KAYARD Auto Hub", "Kayard Motors") removed; `legalName: "Kayard Motor Hub"` added.
* Customer-visible generated references: invoice (`KAYARD-INV-`), inspection report (`KAYARD-IR-`), settlement (`KAYARD-SET-`), booking (`KAYARD-…`) prefixes and the M-Pesa `AccountReference` fallback (`KAYARD`, 6 ≤ 12 chars). Hosted columns are unbounded `text`. **New** references only; historical `KAYARD-…` values remain valid and unparsed.
* Unapplied migration `20261121170000` retargeted to normalise stored brand values to `KAYARD.KE` (it also recognises `KAYARD.KE`). Not applied anywhere hosted.

## Retained on purpose (technical identifiers — renaming would break contracts or production objects)
`kayard_*` database functions/tables, `kayard-*` CSS classes, `X-KAYARD-*` and `x-kayard-*` HTTP headers (webhook/API contracts), env-var and localStorage keys, internal non-customer reference codes (`KAYARD-AI-`, `KAYARD-WF-`, …), legacy-value detectors, and test fixtures that model legacy stored values. Renaming these needs a versioned deprecation plan and owner approval (see remediation plan R-14).

## Still to do by the owner
* Hosted `platform_config` / `system_settings` / `website_settings` brand values are normalised only when the (unapplied) migration is approved, or by editing them in the admin console. Hosted copy was not changed.
* Lower-priority free text in `docs/` and historical handover files still contains the old spelling; they are records, not product surfaces.

## 2026-12-16 evidence
Brand migration `20261121170000` touches only brand config values (exact variants) and never transaction references or legal names. Hosted currently holds `platform_name 'KAYARD '` and `logoText 'KAYARD'` (read-only), which it would normalise to `KAYARD.KE` once approved. Hosted tagline "PREMIUM AUTOMOTIVES MARKETPLACE" is untouched; owner to confirm the tagline. `validate:brand-identity` OK.
