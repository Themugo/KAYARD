# A. Phase 1 audit — homepage reference redesign (2026-12-01)

Authority: the reference screenshot is the design authority; the existing app is the functional authority. Status labels: VERIFIED / FAILED / BLOCKED / NOT TESTED.

## Data flow (verified by reading source)
| Item | Finding |
|---|---|
| Route / page | `/` → `VehicleMarketplace.tsx` (`isHomePage`), wrapper `.kayard-homepage`. |
| Hero | `PremiumHero.tsx` is presentation-only. Parent owns state (`heroLeftVehicle`, `heroPairIndex`, handlers). |
| Featured source | `getCars({featured:true})` + `getCurrentFeaturedCampaignCarIds`; policy in `heroSelection.ts`: campaign → real featured → illustrative cut-outs. |
| Is the featured vehicle real? | Yes when a campaign or `featured` listing exists (real listing, real destination). Only when none exist does the hero fall back to illustrative artwork, which is labelled illustrative and gets **no** "View Listing" action. No vehicle is hardcoded. |
| Image source | Listing photos (`images[0]`), rendered with `object-fit: contain`. |
| Carousel | Parent-owned index; image, name, description, price and destination change together; slide count = real vehicles. |
| Trust / shortcuts | Existing supported messages (Verified Listings, Trusted Sellers, Secure Transactions); four shortcuts wired to existing callbacks (Find a Car, Sell a Car, Auctions, Verified). |
| Categories | Existing supported chips (All, SUV, Sedan, Pickup, Hatchback, Truck, Electric, Hybrid); "All" restores the category state. |
| Search / filters | One canonical search field + the existing filter drawer/sidebar. No second search engine added. |
| Toolbar / card / pagination | Existing toolbar (sort, grid/list, columns), canonical `InventoryCardMedia` card, existing pagination. |
| Bottom nav | `MobileBottomNav` (5 items) unchanged. |
| Tokens | Hero tokens `--kk-*`; catalogue tokens `--kr-*` (new file, scoped). |
| Tests / validators | See B. |

## Gaps found against the reference
1. Hero was a centred/stacked layout; reference is two-column with outlined pill, underline heading, framed photo with `n / N` counter and overlaid arrows.
2. Featured details were a floating caption; reference is a compact full-width teal panel with badge, name, description, "View Listing".
3. Tiles did not straddle the hero edge.
4. Search sat inside the panel; reference puts search + Filters above a white "Vehicle Inventory" panel.
5. No bell in the header for signed-in users.
6. Chips were 32–34px; phone cards showed three spec rows and one column at 360px.

## Constraints honoured
No API, schema, selection-logic, auth, route, role, payment, auction or escrow change. No demo inventory.
