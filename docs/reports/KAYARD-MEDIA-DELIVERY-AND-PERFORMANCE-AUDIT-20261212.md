# KAYARD KE — Media Delivery, Listing Photos and Marketplace Performance Audit

**Date:** 12 December 2026  
**Baseline:** `KAYARD-KE-PRODUCTION-IDENTITY-DATABASE-RECONCILED-20261211.zip`  
**Scope:** listing creation media durability, Cloudinary delivery metadata, public vehicle image mapping, gallery image loading and inventory request latency.

## Findings

### Critical — selected images were persisted as temporary paths

`backend/controllers/carController.js` created the listing with `/uploads/<temporary-file>` image records, returned HTTP 201, and only then attempted Cloudinary uploads using `setImmediate`. A process restart, worker interruption, upload failure or temp-file cleanup could leave a public listing with broken or incomplete images. This is the primary source-level defect matching the reported symptom.

### High — image variants were not consistently used

The Cloudinary upload service already returns original, card, thumbnail and responsive variants. The public vehicle mapper previously discarded all image metadata except `url`, and gallery cards used the original URL. This increased transfer size and slowed gallery rendering.

### Medium — double lazy-loading delay

The shared `LazyImage` first waited for an intersection observer, then set the actual image element to `loading="lazy"`. This can cause a second browser scheduling delay after the component has already decided the image is in view.

### Medium — long inventory retry budget

The marketplace inventory request used a 20-second first timeout followed by a 45-second retry. This could leave a slow or unavailable API appearing to hang. It is now bounded to 8 seconds plus one 15-second retry; stale cached inventory remains available under the existing stale-while-revalidate design.

## Corrections made

1. Upload all selected listing images to Cloudinary before inserting the listing or returning success.
2. Use the existing all-or-nothing `uploadMultiple` implementation; it removes successful sibling uploads if another selected image fails.
3. Persist durable Cloudinary URLs, public IDs, thumbnails, card and responsive variant URLs, plus safe media metadata. Never persist local `/uploads` paths for new listings.
4. Clean temporary multipart files after Cloudinary confirms the full batch.
5. If the listing database transaction fails after upload, delete the newly uploaded Cloudinary assets best-effort so they do not become orphans.
6. If the atomic idempotency RPC reports a replay or conflict after upload, delete the redundant newly uploaded assets.
7. Preserve the existing `Vehicle.images` public contract as original URL strings, while selecting the card/thumbnail variant for the card's `image` field.
8. Generate responsive Cloudinary URLs with explicit `f_auto`, `q_auto:eco`, width and `c_limit` transformations. Replace rather than stack an existing transformation segment.
9. Use responsive `srcSet` and `sizes` on gallery vehicle cards.
10. Avoid a second browser lazy-load delay after intersection observation has already activated a shared `LazyImage`.
11. Bound inventory API timeout/retry to 8s + 15s rather than 20s + 45s.
12. Add `validate:media-delivery-performance` source regression validation.

## Database and storage impact

- No new Supabase table or migration is required: `cars.images` already stores JSON image records and the public projection already allowlists `images` for both summary and detail responses.
- Cloudinary remains the durable public image store; Supabase remains the listing metadata store.
- Existing Cloudinary `kayard/cars` folder and historical public IDs are intentionally preserved. This correction does not rename existing media paths or rewrite old listing records.
- Existing listings with `/uploads/...` or missing Cloudinary metadata require a separate read-only inventory audit and controlled repair/backfill. No existing records were rewritten in this source pass.

## Verification

- `node --check backend/controllers/carController.js`: PASS.
- `node --check backend/config/cloudinary.js`: PASS.
- `node scripts/validate-media-delivery-performance.mjs`: PASS (9/9).
- ZIP integrity: PASS.

## Not executed / release gates

- Full frontend TypeScript check, Vitest/Jest suites and production build were not run because this extracted archive has no `node_modules` installed.
- No live Cloudinary upload or browser network waterfall was executed in this environment.
- Render production environment variables and Cloudinary account health were not independently inspected.
- Existing listings were not modified. A read-only scan should identify temporary `/uploads/` references, missing image URLs, and Cloudinary delivery failures before any repair.

**Release status: source correction prepared; production deployment and real multi-image end-to-end verification still required.**
