# Mobile Navigation Audit (Phase 1) — 2026-12-01

## Architecture
* React 19 + Vite + TS, `react-router-dom` for `/login`, `/register`, `/notifications`, `/admin`; the app shell is **state-driven** (`activeNav` in `App.tsx`, resolved from `?nav=`), not one `<Route>` per page.
* **One** mobile menu: the drawer inside `src/components/Navbar.tsx` (opened by the header hamburger and by the `kayard:open-mobile-menu` event). Destinations come from the single code-owned config `src/components/navigation/navConfig.ts` (admin may only reorder/hide). Desktop navigation is the same config rendered at `lg` and up (`kayard-nav*` classes); the drawer and dock are `lg:hidden`.
* Bottom navigation: `src/components/MobileBottomNav.tsx` (personal dock, mounted by `App.tsx` when `showPublicMobileDock`, returns `null` for dealer accounts) and a **second** dock `AuctionMobileDock` (`components/auction/AuctionInteractionLayer.tsx`) shown instead on `auctions` / `payments` / `profile` for signed-in users.

## Existing hierarchy (all preserved)
| Primary | Submenu destinations (`navId`) |
|---|---|
| Marketplace | Browse vehicles `marketplace`; Saved vehicles `saved` (signed-in); Vehicle financing `financing` |
| Auctions | Live now `auctions:live`; Starting soon `auctions:scheduled`; Completed `auctions:ended`; Saved for you `auctions:saved` (signed-in) |
| Auto Services (`inspection` id) | Inspect before you buy `services:inspect`; Find mechanic/garage `services:find`; Roadside & recovery `services:roadside`; My requests & reports `dashboard:buying` (signed-in) |
| Escrow | How escrow works `escrow:journey`; My escrow deals `dashboard:deals` (signed-in); Start a protected transaction `escrow:create` |
| Support | direct link `support` (no sub-destinations) |
Role-dependent drawer sections: dealer workspace, staff workspace (+Admin Console), provider (mechanic) workspace, personal account (+My Vehicles for seller roles); plus Quick access (Price Alerts, Compare) and the Sell Vehicle / Add Vehicle CTA and county line. Dealer/staff accounts hide personal destinations (`visibleChildren(..., hidePersonalDestinations)`).

## Existing behaviour (already good — kept)
Modal `role="dialog" aria-modal`, focus moved in on open, Tab trap, Escape closes and returns focus to the hamburger, backdrop dismiss, body+html scroll lock with exact restore, visual-viewport resizing, `aria-expanded/controls` on expanders, session-hint skeleton to stop sign-in flash.

## Problems found
1. **Design differs from the approved reference**: a rounded bottom-sheet, "KAYARD MENU" text header (no logo), 2-column *card* grid per section, per-section coloured icon tiles (5 competing accents), welcome card, quick-access/workspace card panels.
2. **Row tap does not expand**: the label is a link (navigates) and a *separate* chevron-down toggles the submenu — the reference's right chevron implies expand; navigating when a person meant to expand is the exact failure the brief warns about.
3. **CSS accumulated in layers** (`kayard-navigation.css`, 1,394 lines): the drawer and the dock are each defined 2–3 times (e.g. dock at lines ~696 and ~1310 plus `index.css`), with `!important` overrides and conflicting `z-index` (100/120/140). Hard to reason about.
4. **Two bottom docks** (personal vs auction) with different item sets; a signed-in person on Auctions sees a different dock.
5. **Dock hidden while menu open** (`body.kayard-mobile-menu-is-open .kayard-mobile-bottom-nav`), whereas the reference shows it beneath the menu.
6. **Dock items differ from the approved target** (Home / Search / Sell / Messages / Account vs Home / Buy/Sell / Auctions / Services / Account). Auctions and Auto Services have no dock entry.
7. **Missing destinations**: there is **no** "How It Works" page and **no** "About KAYARD KE" page. Both footers link those labels to Home (`page: 'home'`). `MarketplaceContext` maps `how_it_works`/`about` to `/about`, which has no route. The orphan `components/layout/{Header,Footer,CustomerLayout}.tsx` are not used by the app shell.
8. The brand logo asset `/branding/kayard-ke-logo.png` (+ `-dark`) exists and `Navbar` already handles wide lock-ups via `BrandingContext`; the drawer header does not use it.

## Proposed changes
* `Navbar.tsx` drawer markup only: logo header + tagline + close; five *rows* (icon, label, right chevron) whose whole row is a `<button aria-expanded>` that expands the submenu (the section's own landing page becomes the first submenu entry — "All <section>" — so **no destination is lost**; Support, having none, stays a direct link); full-width turquoise Sign In / Create Account CTA for signed-out; signed-in keeps account/workspace/quick-access/sell as minimal rows (no cards); secondary outlined buttons **only for destinations that really exist** (none today — see item 7; no placeholder or invented route).
* New `src/styles/kayard-mobile-menu.css` final, single-purpose layer for the drawer + dock; remove superseded drawer/dock rules instead of stacking another override.
* `MobileBottomNav.tsx`: Home, Buy/Sell, Auctions, Services, Account with consistent outline icons, wired to existing destinations (`marketplace`, `discovery`, `inspections`, `dashboard:account`); dock stays visible under the open menu (menu ends above it).
* Update tests/validators that encode the old visuals, never weakening behavioural assertions.
## Regression risks
~24 validators/tests reference drawer/dock classes; dealer dock suppression; role gating; scroll lock; `AuctionMobileDock` interplay; Messages leaves the dock (stays in the drawer and header).
