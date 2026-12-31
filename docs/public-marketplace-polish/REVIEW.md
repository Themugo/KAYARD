# Public marketplace polish — isolated review
Baseline: `75dda18558ccac879cd8b0ff327b2d3205964010`. Production/main are not part of this review push.

## Scope
- Mobile catalogue text only: make/model/year, full price, known specs, locality, public seller classification. Approved media component, photo source/fit/position, square frame, card structure, spacing, favourite/contact control rules and desktop catalogue are unchanged in source.
- Public vehicle detail sheet (canonical and quick view): title/price, bounded gallery thumbnails, external controls, original fullscreen photo, compact real specifications and dealer/seller actions.
- Public dealer directory/showroom: business profile, dealer-scoped backend filters/pagination, public directions link, existing inventory cards. No private dashboards.
- Listing-specific inspection entry resolves the authoritative public listing ID and carries the reference through the existing provider/package journey. The existing AS-06 booking safety gate is retained and is not certified as a live payment/booking path.
- Financing remains an estimate only and appears only with supported explicit eligibility. Missing data is not invented.

## Verification
Focused local tests: 5 suites, 140 passing tests, including phone card title and actions, gallery navigation, dealer filters and inspection listing resolution. The separate branch-only workflow compares the exact baseline and proposed changes in Chromium with fixture API requests and no production writes. Browser certification depends on the workflow result and visual review; neither is implied by these unit tests.
No approved precise geocoordinates were available in the public models; directions use the actual published verified dealership locality as a map search. No invented pin, private address, booking/payment activation, or changes to dashboards, homepage heroes, auction pages, global navigation, or shared image components.

Review follow-up: fixed browser fixture request scoping (API only; canonical pages are no longer intercepted), retained explicit "no inspection report is attached to this listing" wording, and adapted the inspection validator to the new package-aware provider-profile callback. The generated light/dark palette outputs remove only aliases no longer used by any TSX/JSX source; no existing used colour rules change. Targeted results: inspection validator 37/37; service hub tests 21/21; theme plus service-finder tests 25/25, including selection/sign-in return with a published pre-purchase package.

Chromium review follow-up: the 22 viewport/theme cases passed the page/gallery/thumbnail/showroom checks. The exact before/after geometry comparison found unchanged hero, catalogue photo media dimensions, fit/position, favourite/contact control dimensions, and desktop card dimensions; one long-title fixture grew by 1.3 CSS px at three phone widths in each theme. The next revision reduces the text-column row gap by 1px only (not the image box or card padding) and improves seller contact alignment and mobile showroom filter density. The final revision must repeat the visual comparison.
