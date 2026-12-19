# Homepage routing audit — 2026-12-18

## Reported defect
"Sell a Car" on the homepage opened the Platform Operations Dashboard under a "Create Listing" breadcrumb (signed in as an administrator).

## Root cause
The tile sends every account to the personal dashboard section `create-listing`. That section exists only for personal (`user`) accounts. Any other role fell through to the generic role dashboard, so staff saw the operations dashboard, and dealers landed on the dealer overview instead of New Listing.

## Fix
- `src/utils/sellDestination.ts`: one rule for where a sell action leads, by account type.
- `src/App.tsx`: personal accounts stay on Create Listing; dealers go to their workspace inventory (New Listing for the Sell a Car action); staff go to Listing Management (`/admin/cars`) when their permissions allow it, otherwise their admin home; signed-out visitors go through sign-in and return.
- `src/utils/homeLink.ts` + `VehicleMarketplace.tsx`: hero slide links typed in the Hero editor are now resolved before use. Known public destinations, internal paths and https addresses open; anything else (typos, `admin`, `javascript:`, `//host`) falls back to the default action. Before, an unknown value was written to `?nav=` and rendered a blank page.

## Audited controls (Chromium, mocked API; `ci/image-visual/home-routing-e2e.mjs`)
Result at 390px: 27 checks; at 1280px: 19 checks; all pass (the one expected-absence check is the staff mobile menu, which has no sell action by design).
| Control | Signed out | Personal | Dealer | Staff |
|---|---|---|---|---|
| Sell a Car tile | sign-in | Create listing | New listing (dealer workspace) | Listing Management |
| Header / mobile menu Sell or Add Vehicle | sign-in | Create listing | New listing | n/a (staff menu is administration) |
| Auctions tile and dock | auctions | auctions | n/a | n/a |
| Verified tile and Services dock | inspections | inspections | n/a | n/a |
| Find a Car tile | scrolls to inventory | same | n/a | n/a |
| Account dock | sign-in | account | no dock | n/a |
| Sell Your Vehicle, Request an Inspection | works | works | inventory | n/a |

## Not exercised
"View Auctions" and "View Listing" (featured vehicle) only render with live auction/featured data; the mocked run did not show them. Hero slide links were covered by unit tests, not in the browser.
