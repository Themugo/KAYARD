# KAYARD KE — R18 Mobile Navigation Final Closure & Informational Pages (2026-12-01)

Nothing was committed, pushed, deployed or written to hosted/production data. No migrations were applied. Backend untouched.
Status labels: VERIFIED / FAILED / BLOCKED / NOT TESTED.

## Release decision: **CONDITIONAL PASS**
Application behaviour for this scope is VERIFIED in a real browser engine and the automated suites. The decision is conditional (not PASS) because physical-device testing and a restorable snapshot/owner approval are outstanding, and three homepage/dealer audit scripts unrelated to navigation are stale (see §7). Do not call it production-certified.
Staging is not approved on the build alone: staging approval additionally needs (1) physical iOS + Android pass, (2) owner confirmation of the About-page mission wording, (3) owner supply of Git evidence / approval to commit.

## 1. Preserved design (unchanged)
Navy surface, logo + close button, five rows, thin separators, outline icons, turquoise Sign In / Create Account CTA, five-item dock, expandable submenus (rows never navigate), Messages kept in the drawer for signed-in users.

## 2. Changes in R18
| Item | Change |
|---|---|
| Tagline | Exactly `VEHICLE MARKETPLACE`. The old logo PNG had "PREMIUM VEHICLE MARKETPLACE" baked in, so two wordmark-only crops were created (`public/branding/kayard-ke-logo-dark-wordmark.png`, `kayard-ke-logo-wordmark.png`) and the tagline is live text. Accessible name: "KAYARD KE – Vehicle Marketplace". |
| Quick Access | Removed from the drawer (no documented functional requirement). Price Alerts remain creatable from vehicle pages and reviewable/removable in the dashboard; Compare remains in the dock and marketplace. |
| How It Works | New real page at `/how-it-works` (`src/pages/InfoPages.tsx`). Nine stages, each tied to an existing operational feature, with explicit limits (not a lender; escrow only where badge shown; no dispatch for roadside; not a bank/insurer). |
| About KAYARD KE | New real page at `/about`: brand (operated by KAYARD MOTOR HUB, as already stated in the published Terms), Kenyan focus, mission, ecosystem (buyers/private sellers, dealers, inspection businesses, garages/services), trust. No registration details, awards, partners, customer numbers or statistics. |
| Navigation | Drawer buttons How It Works / About (outlined, 52px) → real routes; public footer links added; both pages carry a legal/help footer nav. Routes added once each to the path switch in `App.tsx`, `knownRoutes.ts`, `pageTitle.ts`, `seoMeta.ts` (indexable). No existing route or nav config changed. |
| Legacy scripts | Updated, not deleted, coverage kept: `browser-certify-mobile-nav.mjs` (dock finder now matches the new dock; search locator and filter-button regex were already stale before this work; dock history test now taps Auctions/Account), `browser-accessibility-audit.mjs` (filter-button regex), `validate-mobile-menu-quick-access.mjs` (now asserts removal AND that Price Alerts/Compare remain reachable elsewhere), `validate-unified-mobile-menu.mjs` (3 assertions). New `validate-info-pages-r18.mjs`. |
| Tests | Navbar tests rewritten for the removal/tagline/buttons; new `InfoPages.test.tsx` (6 tests: route registration, nine stages in order, no over-promising, link allow-list, About content, no invented facts); `PublicSweep1105` previously asserted `/about` was a 404 — now asserts it is a known page and uses `/careers` as the not-found example. Dark-theme generated CSS regenerated. |
| Findings fixed during certification | Logo link on the new pages was under 40px tall at ≥414px (now 44px); header on the new pages showed the old "PREMIUM…" logo and wrapped at 390px (now the same lockup as the menu, "Back to home"). |

## 3. Destinations preserved
All primary rows and every submenu destination (Browse vehicles, Saved vehicles, Vehicle financing, All/Live/Starting soon/Completed/Saved auctions, Auto Services children, Escrow children, Support) discovered and clicked in the certification; role workspaces (buyer, dealer, admin) unchanged; Sign In → `/login`; signed-out `/admin` → sign-in.

## 4. Test evidence (see `evidence/`)
All results are from the final build, after the last source edit.

| Check | Result | Evidence |
|---|---|---|
| `tsc --noEmit` | VERIFIED pass | `r18-tsc.txt`, `r18-tsc-exit` (0) |
| Production build | VERIFIED pass | `r18-build.txt` |
| Full frontend suite (vitest) | VERIFIED: 249 files, 2172 passed, 1 skipped, 0 failed | `r18-vitest-full.txt` |
| Browser certification (menu, dock, destinations, CTA, roles, focus/Escape, both new pages at 320/360/375/390/414/430/768/1024/1280/1440, link targets, route protection) | VERIFIED 265/265, three consecutive runs | `r18-run1..3.txt` |
| Legacy mobile-nav certification (reconciled) | VERIFIED 91/91 | `r18-legacy-mobile-nav.txt` |
| Dock clearance audit | VERIFIED 64/64 pages | `r18-dock-clearance.txt` |
| Accessibility audit (axe, keyboard) | VERIFIED 26 screens, 0 violation groups, 10 keyboard checks 0 failing | `r18-a11y.txt` |
| Validators | 356 pass / 3 fail — all 3 environmental (see §6) | `r18-validators.txt` |
| Authentication journeys | VERIFIED in browser: CTA → `/login`; signed-out `/admin` redirected to sign-in; buyer/dealer/admin sessions render menu and public pages | certification runs |
| Role-based journeys | VERIFIED: buyer, dealer (no personal dock, dealer workspace entries), admin (Admin Console), guest | certification runs |

Browser tests use Chromium via Playwright against `vite preview` with `/api/**` answered at the network boundary (no backend or database is available in the sandbox). That is emulation of the network, not a live-backend test.

## 5. Physical-device testing — BLOCKED / NOT PERFORMED
No Android or iOS physical device was available. All widths above were tested with Chromium viewport emulation (touch + mobile flags) only. **This is not physical-device certification.** Still to be done on real hardware by the owner/QA: iOS Safari (notch/home-indicator safe areas, dynamic toolbar, momentum scroll and scroll-lock inside the menu), Android Chrome (gesture navigation bar, soft keyboard), screen readers (VoiceOver, TalkBack), and an install-time check of the portalled menu with real touch.

## 6. Environmental vs application failures
Environmental (not application defects, unchanged by this work):
- `validate-communications-provider-certification` — email and SMS providers "NOT CONFIGURED" (needs Brevo/Daraja credentials).
- `validate-live-runtime` — missing `SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`.
- `validate-local-supabase` — Docker daemon unavailable.

Application/test findings found and fixed during R18: new-page logo link under 40px; old logo tagline in new-page header; obsolete assertions (`/about` expected 404; "no How It Works button"); stale dark-theme layer; three navigation scripts targeting the old dock/search/filter labels.

## 7. Open items (not fixed — outside this scope, reported honestly)
Three older audit scripts fail on homepage/dealer content unrelated to navigation and were not changed: `browser-journeys-phase1-4.mjs` (J2 filter click timeout), `browser-journeys-mi02.mjs` (waits for an "SUV" hero button that is no longer rendered), `browser-audit-dealer-states.mjs` ("loading" state: 2 elements wider than the viewport inside the dealer overview at 320–390). They exercise the approved homepage hero and the dealer dashboard, not the menu or dock. I did not run them against the pre-change build, so I cannot prove they failed before; the evidence is that they fail on selectors/content outside the code I touched. NOT RECONCILED; please decide whether to schedule a separate pass.

## 8. Owner decisions still open
1. **Mission wording** on About is composed from existing site copy ("trusted sellers across Kenya", "transparent bidding", safer transactions). No official mission statement exists in the project; please confirm or supply the approved text.
2. **Logo tagline elsewhere:** the desktop header, footer and homepage still use the logo image whose baked-in tagline reads "PREMIUM VEHICLE MARKETPLACE" (and admin-uploaded logos are owner-controlled). The exact tagline was applied to the mobile menu and the two new pages as requested. Say if the default logo asset should be replaced site-wide.
3. Footer already contains a duplicate "Escrow Services" link (pre-existing); left untouched.
4. The "Back to home" header on the new pages is a minimal standalone shell (like Terms/Privacy); say if you want the full app header on them instead.
5. Commit/push/deploy: awaiting explicit approval and the Git evidence from the earlier round.

## 9. Files changed in R18
Created: `src/pages/InfoPages.tsx`, `src/__tests__/pages/InfoPages.test.tsx`, `scripts/validate-info-pages-r18.mjs`, `public/branding/kayard-ke-logo-wordmark.png`, `public/branding/kayard-ke-logo-dark-wordmark.png`, this report and evidence.
Modified: `src/components/Navbar.tsx`, `src/styles/kayard-mobile-menu.css`, `src/App.tsx`, `src/utils/{knownRoutes,pageTitle,seoMeta}.ts`, `src/styles/dark-theme.generated.css`, `src/__tests__/components/Navbar.test.jsx`, `src/__tests__/pages/PublicSweep1105.test.tsx`, `scripts/{browser-certify-mobile-menu-20261201,browser-certify-mobile-nav,browser-accessibility-audit,validate-mobile-menu-quick-access,validate-unified-mobile-menu}.mjs`.

## 10. Screenshot evidence (`screenshots/`)
Final mobile menu: `menu-guest-360/390/430.png` · Marketplace expanded: `menu-marketplace-expanded-390.png` · Auto Services expanded: `menu-auto-services-expanded-390.png` · How It Works: `how-it-works-360/390/430/1280.png`, `how-it-works-390-full.png` · About: `about-360/390/430/1280.png`, `about-390-full.png` · Bottom navigation: `dock-guest-320…768.png` · Desktop navigation: `desktop-1280.png` · Also buyer/dealer/admin menus and landscape.
