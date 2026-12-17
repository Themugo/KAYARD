# KAYARD.KE — Premium Vehicle Image Presentation Upgrade (2026-12-17)

Scope: local code only. Nothing committed, pushed, deployed, migrated or written to hosted data. No real listing photos altered.

## A. Findings (root cause, evidence-based)
1. **Cloudy look was mostly CSS, not compression.** Inventory cards used `object-contain p-1` on a pale teal gradient, and `homepage-redesign.css` forced `object-fit: contain` on `#EEF5F4`. This produced letterbox/pillarbox bands that merge with pale photos (reproduced: `evidence/before-*.png`). `LazyImage` held images at 0.3 opacity until load; the detail gallery added a navy gradient overlay and 0.3 opacity.
2. **Oversized delivery.** Inventory cards received full 1400px URLs for a ~134 CSS-px box (needs ~401 device px at 3x).
3. **Destructive upload.** `uploadImage` applied `T.full` (c_limit 1400x900, q_auto:good) as an *incoming* transformation; `preserveOriginal` was read but ignored. Newly uploaded originals were already resized and recompressed.
4. **Shadow-file bug.** Vite resolves `src/utils/helpers.js` before `helpers.ts`; runtime srcset ignored the `.ts` logic and mislabelled widths.
5. **Authenticity violations.** `LazyImage` and six other views substituted Unsplash/Pexels/placehold.co photos when a real listing photo was missing or failed.
6. **Soft card variant.** `components/VehicleCard.tsx` used the 600x400 variant with contain + padding.

## B. Changes
- New `src/utils/vehicleImageSources.ts` (single srcset/fit implementation; `q_auto:good`, no eco/blur/effects) and `src/components/media/VehicleImage.tsx` (srcset, lazy/priority, cover for landscape, contain for portrait/panoramic, neutral `#EEF2F3` stage, opacity 1, no filters, clean "Photo not available" fallback, no retries).
- Adopted by `InventoryCardMedia` and `VehicleCard`; `helpers.getCloudinarySrcSet` delegates to the canonical module; `LazyImage` rewritten (no stock fallback, no dimming).
- Removed stock fallbacks: CartyGrid, CarDetailWidgets, GalleryModal, PriceAlertModal, both DealerHub files. Detail overlay/dimming removed.
- Mobile list card: compact Verified badge, compact counter without backdrop blur, counter hidden if the image failed; favourite untouched (still stops propagation/auth).
- Upload: originals preserved by default (no incoming transformation); `url` is a derived 1400 rendition, `original_url` is the untouched asset; derived variants share the same `public_id`. `preserveOriginal:false` keeps the old behaviour.
- Regenerated `dark-theme.generated.css` (colour class change). Validators that encoded the old "contain/eco/pale" policy were updated to the new policy (5 files; semantics changed deliberately, not removed).

## C. Before/after
`evidence/before-{360,390,430,768,1280}.png`, `evidence/after-*.png`, `evidence/final-{360..1440}.png` (+ JSON). Fixtures are labelled SYNTHETIC; no real photos used.

## D. Testing (executed on final code)
| Check | Result |
|---|---|
| `tsc --noEmit` | clean |
| Frontend vitest | 262 files / 2332 tests passed (after regenerating dark theme; one run had 1 failure, fixed) |
| New tests | 22 frontend (media) + 5 backend (original preservation) pass |
| Backend Jest (all dirs sequentially, incl. 188 regression suites, security, escrow, auth) | all passed |
| Backend Vitest / node:test | 69 / 34 passed |
| Validators | 13 failing = same pre-existing set as before; 5 image-policy validators updated and pass |
| `npm run build` | succeeds (chunk-size warning pre-existing) |
| Chromium harness, 360/390/430/768/1024/1280/1440 | no overflow; opacity 1, filter none; cover for 3:2/4:3/16:9, contain for portrait |

## E. Admin impact
No new admin setting and no per-photo control added. Classification, canonical source:
- Technical: upload limits (5 MB, 10 files, `backend/middleware`/`listingLimits.js`), Cloudinary transforms (`backend/config/cloudinary.js`), srcset widths/quality (`vehicleImageSources.ts`) — developer-managed.
- Security-critical: storage credentials, signed/private uploads, validation — env/server only, never exposed.
- Business: none needed; fit policy is code.
- Monitoring: image failure rate could be observed later (not added).

## F. Risks / verification levels
- Locally implemented + unit tested: all of the above.
- Browser verified (local synthetic fixtures): layout, fit, opacity, overflow at 7 widths.
- NOT verified: real Cloudinary delivery (fixtures are not Cloudinary URLs, so the srcset derivation is unit-tested only); hosted behaviour; full DB-journey suite NOT re-run after image changes (last 63/63 predates them); accessibility audit limited to alt/aria/label review, no automated axe run; 360px mileage text clips ("km") — pre-existing, unchanged; 10 extra thumb requests at 360px in the harness (cause not isolated).
- Existing hosted images were uploaded with the old destructive transform; they are not recoverable to true originals.
- `helpers.js` shadow file kept (retirement = owner decision). `MarketplaceContext.tsx` legacy demo defaults still reference stock photos (flagged, untouched). Header logo image contains the text "PREMIUM VEHICLE MARKETPLACE"; the required tagline is "VEHICLE MARKETPLACE" (asset, not changed).

## G. GO / NO-GO (this change only)
**Conditional GO for review and staging**, NOT a production GO: journeys not re-run, real Cloudinary output not checked. Overall release decision remains NO-GO from earlier phases.

## H. Follow-up audit (2026-12-17, later)
- **CI/deploy blocker:** `npm audit --audit-level=high` failed on critical Vite advisory (8.2.0–8.2.4). Bumped vite 8.2.4 -> 8.4.4 (package.json + lock). Verified locally: audit exit 0 (moderate only), typecheck, build, verify:dist, release/deployment/vercel/backend-boot/phase6/V14/lucide validators, frontend suite 262 files / 2332 tests.
- **Fixed:** 360px list card mileage was clipped ("189,000 kr"); first spec column now sizes to content (browser-verified at 360).
- **Fixed:** `MarketplaceContext.addNewVehicle` fabricated a stock photo, a fake dealer ("Apex Luxury Motors"), rating 4.9 and `isDealerCertified: true`; now no photo, neutral seller, rating 0, not certified unless supplied. (Only caller is `DashboardPage`, which is not routed.)
- **Not changed (need owner decision, not code defects):** 13 pre-existing validator failures — 3 need credentials/Docker (live-runtime, local-supabase, communications-provider-certification); the rest assert earlier implementations (hero, role sets, communication event wiring, Brevo gateway check, duplicate migration bodies). Rewriting them without owner confirmation would weaken them. Card status redesign awaits owner decisions. Header logo image text vs tagline unchanged.
- **Not verified:** 10 extra thumbnail requests at exactly 360px (likely the grid-mode strip loading before the harness switches to list; not proven); backend `npm test` in one process is OOM-killed in this sandbox (per-directory runs pass); DB journeys not re-run.
