# Mobile catalogue: fixed photo frame and listing row (2026-12-31)

Scope: phone catalogue cards only (`#market-results[data-phone-catalogue="true"]`, below 768px). Homepage hero, backend, queries, filters, sorting, routes, favourites, seller contact and permissions are untouched.

## Audit (main f9f612616)
- Two competing phone photo systems: the compact catalogue (16:9 frame) and an "adaptive" homepage mode that measured every photograph and resized the frame per card (`data-adaptive-phone-photo`, `--phone-photo-ratio`, `data-phone-photo-wide`). Frames and card heights therefore differed card to card (a portrait photo produced a card about 2.5 times taller than a landscape one).
- A legacy `max-width:148px` list-media rule in `src/index.css` capped the frame on wider phones.

## Change
- One frame for every card: 3:2, column `minmax(124px, 46%)`, `object-fit: contain`, centred, neutral field background, 1px hairline, 3px inner padding. Size comes only from CSS, never from the photograph, so nothing shifts when an image loads.
- Missing or failed photo: the existing `VehicleImage` fallback fills the identical frame.
- Removed the adaptive measuring path (prop, state, CSS, tests). Replaced by `data-fixed-frame`.
- Only the favourite button remains over the photo. Photo counter, expand button, bottom bar and badges were already off on the phone catalogue and are asserted absent. Seller verification and auction/escrow/inspection status stay in the details area, only from existing record fields.
- Details: title (3-line clamp), price, specs in a 2-column grid ordered fuel, transmission, mileage, location (location clamps to 2 lines; missing specs simply do not render), then View Details / Contact Seller full width (44px).
- Files: `InventoryCardMedia.tsx`, `VehicleMarketplace.tsx` (data-spec attributes, adaptive wrappers removed), `homepage-classic-teal.css`, tests, `e2e/design-polish/catalogue_photo_fit_audit.cjs` and `compare_catalogue_photo_fit.cjs` (expectations moved to the fixed-frame contract), new `e2e/design-polish/catalogue_fixed_frame_audit.py`.

## Verified (actually run)
- Headless Chrome 158, fixture API and local fixture images only, 360/375/390/430/480px light, 360/390/480 dark: all eight fixture cards (landscape, portrait, square, 4:3, 21:9, 1400x646 dealer ratio, no image, broken image URL; long title, long location, KSh 125,000,000, missing specs) have an identical frame (148x99, 155x103, 162x108, 180x120, 203x136); no horizontal overflow; no page errors; one favourite button and no counter/verified overlay; actions inside the card and at least 40px tall.
- Desktop/tablet regression: catalogue region pixel-identical before and after at 768, 1024 and 1440px.
- `tsc --noEmit` clean; production build OK; full vitest 285 files / 2567 passed, 1 skipped; validator sweep: 43 failures, all failing identically on main (none new).

## Not verified
- No real phone or real browser sessions; Chrome emulation only. No live data; fixtures only. The Node review workflow (`mobile-homepage-polish-review.yml`) was updated but could not be run here.
- Auction indicators, contact seller, favourites and navigation are covered by the existing unit tests, not re-exercised in a browser here.
- Trade-off: a tall portrait photo is fully visible but small inside the 3:2 frame.
