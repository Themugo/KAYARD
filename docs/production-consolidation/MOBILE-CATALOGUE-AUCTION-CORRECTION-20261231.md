# KAYARD — Mobile catalogue recovery and public auction redesign
Date: 31 December 2026
Baseline: user-supplied KAYARD-square-contain-update.zip; approved desktop/mobile auction references and accompanying implementation brief.

## Audit and decisions

- Mobile catalogue: the previous attempt fixed the stage square but used plain contain for every source, leaving conspicuous flat letterbox/pillarbox areas. A square is non-negotiable; fitting an arbitrary rectangle into a square without cropping, stretching, or unused space is mathematically impossible. Preserve every original source pixel in the sharp foreground, maximize it with contain, and fill only the remaining gutters with a soft, subdued copy of the very same already-loaded rendition. No stock photography, generated vehicle details, zoom, stretching, new photo assets, or different vehicle. A true square does not require the decorative layer. A portrait with the car already tiny in the source remains small, and a photo already cutting off a vehicle cannot be repaired by CSS.
- The mobile catalogue holds the photo at 40% of the internal card width. Content is intrinsically sized, with a compact gap, full wrapped information and a 44px contact icon. The whole photo remains a detail action; the save action is distinct. No new full-width button row or altered desktop marketplace design.
- Public auction discovery previously had tutorial cards, a horizontal status strip, excess supporting panels and legacy styles with important declarations. Replace those with the existing canonical route's exactly four functional status cards (Live now, Upcoming, Completed, Saved), All auctions link, controlled filters and horizontal auction records. No second auction page.
- Desktop: four equal records across sufficient width; responsive toolbar; 3-column horizontal cards at wide desktop, 2 at intermediate desktop and 1 where space is constrained. Compact split auction hero with diagonal accent and actual eligible auction picture if available. Photo uses complete fit; same-source quiet gutter treatment for mismatched ratios. If no actual featured photo, the hero is text-only. No invented listing.
- Mobile: compact text-only auction hero as approved, 2x2 record cards, full-width search, paired category/sort and Filters/Refresh, and one compact horizontal auction card per row. Native disclosures retain essential rules and account links without the earlier tutorial/aside. No artificial minimum-height page gaps; keep footer clearance.
- Reuse Classic Teal variables for light/dark page, surface, text, borders and actions. Green is confined to a live indicator. Keep shared header/navigation, room, details, payment and bidding logic unchanged.
- Record counts accumulate the returned pages and deduplicate IDs, rather than using the currently displayed page. Existing bounded fetch mechanism retains an unknown (—) count for limited/failed sections. Favorites are paginated at the service's 50-item cap and intersect the public auction catalogue; signed-out or incomplete counts are not mislabeled as zero. Keep existing auth, favorites, route, stale-data and retry behavior.
- Existing source checker had an obsolete literal backend visibility assertion: the supplied code uses the shared publicAuctionListing guard and an available-only scheduled query. Updated the checker to verify those actual guards, not weaken them. No backend source or data was modified.

## Change boundaries

Home hero, desktop marketplace, vehicle details, auction room, bid settlement, backend, database, migrations, deployment settings, and authentication contracts remain unchanged. The shared image component adds an opt-in stage treatment, default off. All existing repository assets and source files are retained. No commit, push, merge, or deployment performed.

## Browser certification (required before deployment)

Browser scripts are included but Chromium could not launch in this environment (missing Playwright Chromium executable and system Chromium binary). No browser screenshot or real-photograph visual verification is claimed. Source-level and component tests cannot certify responsive pixel geometry. Run the existing isolated fixture workflow or local Vite server with a working Playwright Chromium installation:

- npm ci
- npx playwright install chromium
- npm run dev -- --port 5177
- BASE_URL=http://127.0.0.1:5177 node e2e/auction-journey/auction_reference_visual.cjs
- BASE_URL=http://127.0.0.1:5177 node e2e/auction-journey/auction_load_failure_journey.cjs
- Run e2e/design-polish/catalogue_fixed_frame_audit.py with its documented setup and fixture configuration.

The browser auction suite covers 320, 360, 375, 390, 430, 600, 768, 1024, 1280, 1440 and 1920px, both themes, active/all/upcoming/empty states, status counts and actions, filters and no horizontal overflow. The catalogue fixture checks square stage dimensions, no distortion/crop, same-source backdrop, stable loading, touch targets, seller/phone separation and fallback. After fixture certification, manually check actual dealer portrait/landscape/tightly framed photos in production-like preview and compare the desktop homepage against baseline. Do not auto-merge solely on source tests.

## Local validation evidence

- TypeScript type checking: passed.
- Production build: passed (existing bundle-size warning; no compilation failure).
- Focused suite (marketplace, image media, auction discovery, auction load failure, live page and details): 6 files, 123 tests passed.
- Post-adjustment focused rerun (image media and discovery): 2 files, 29 tests passed.
- Full frontend Vitest regression: 286/286 test files; 2,578 tests passed, 1 skipped (2,579 total).
- Auction public error-state source contract: 14/14.
- Search/auction mobile polish source contract: 12/12.
- Browser JavaScript syntax and Python compile checks: passed. Actual browser execution: blocked, missing Chromium. No final visual approval or live-site verification.

The new archive is a full project, not a replacement of only the modified files. Build output, local dependency symlinks, temporary test output and local configuration are excluded.
