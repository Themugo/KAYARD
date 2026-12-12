# KAYARD Gallery Poster / Image Count Audit

**Date:** 12 December 2026  
**Scope:** Listing image persistence, public vehicle mapping, detail-gallery composition, photo counters, and live Supabase image metadata.

## Finding

The public vehicle detail modal was building its gallery from a union of `vehicle.image`, `vehicle.additionalImages`, and `vehicle.images`.

The backend mapper intentionally exposes:
- `vehicle.images`: canonical original image URLs for the complete gallery. The poster is already the first item in this array.
- `vehicle.image`: an optimized card rendition (`card` / `thumb`) of the first gallery image.

Because Cloudinary's optimized rendition has a different URL from the original, URL-based `Set` deduplication did not identify them as the same asset. The detail modal therefore counted the poster rendition as an additional photo.

`coverImage` / `cover_image` is an index into the gallery and must not be treated as a separate image. Choosing a poster reorders the existing array so the selected photo is at index 0; it does not create a new gallery item.

## Source correction

Updated `src/components/VehicleDetailModal.tsx`:
- When `vehicle.images` contains valid URLs, it is now the authoritative gallery list.
- `vehicle.image` is not appended to a populated canonical gallery.
- Legacy records without `images` still fall back to `vehicle.image` plus `additionalImages`.
- Exact duplicate URLs within the canonical list are still removed.

Added a regression test in `src/__tests__/components/VehicleDetailModal.test.tsx` using a distinct optimized Cloudinary poster URL and three canonical gallery URLs. The expected counter remains `1 / 3`, not `1 / 4`.

Extended `scripts/validate-media-delivery-performance.mjs` to check the poster-count contract and legacy fallback.

## Live Supabase read-only audit

Project: `ubvgixwhfybbyjuvxboj`  
Table: `public.cars`  
No production writes or migrations were performed.

The live table currently returned:

| Status | Listings | Stored photos | Invalid cover indexes |
|---|---:|---:|---:|
| available | 3 | 10 | 0 |

Per-listing image counts:
- TOYOTA: 4 images, cover index 0, 4 distinct assets.
- TOYOTA: 2 images, cover index 0, 2 distinct assets.
- 2020 Mazda CX5: 4 images, cover index 0, 4 distinct assets.

No duplicate `public_id` / URL was found within the three active listing arrays. The poster is already represented as the first item in each array. No database deduplication or image deletion is indicated by this scan.

## Other public surfaces checked

- `src/components/detail/VehicleDetailPage.tsx` counts `vehicle.images` directly.
- `src/components/gallery/VehicleCard.tsx` uses the canonical images list and only falls back to `vehicle.image` when that list is empty.
- `src/components/VehicleCard.tsx` counts `vehicle.images` directly.
- Dealer and private-seller photo managers count their stored `images` arrays directly.
- Backend `coverImage` selection moves the selected existing image to index 0 and sets the cover index to 0; it does not append a second photo.

## Validation

- `node scripts/validate-media-delivery-performance.mjs`: **12/12 PASS**.
- Root and backend `node_modules` are not present in this source workspace, so Vitest, TypeScript typecheck, and Vite production build were not run here.
- Live browser verification and deployment were not performed.

## Deployment note

This is a frontend source correction. No Supabase schema change or production data correction is required. Deploy the corrected frontend, then verify a listing with 2–4 photos on desktop and mobile: the poster should appear once, gallery navigation should include exactly the stored photos, and the displayed total should match the seller's photo manager.
