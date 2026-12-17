# Admin control duplication register (2026-12-16)

For each case: all controls, canonical source, consumers, action. "Removed" means removed only after verifying nothing legitimate depends on it; this phase removed nothing (see the report), and linked everything from one index instead.

| ID | Setting | Existing controls | Stores | Public consumer | Canonical | Action |
|---|---|---|---|---|---|---|
| D1 | Platform name, guest browsing, dealer approval, escrow days, bid commitment, max images | Settings > General (`platform_config`) and seeded `system_settings` rows with the same keys (`platform_name`, `allow_guest_browsing`, `require_dealer_approval`, `escrow_release_days`, `bid_commitment_pct`, `max_listing_images`) | two stores | code reads `platform_config` (the six `system_settings` keys have no code reader; VERIFIED by search) | `platform_config` | owner-approved cleanup of the dead rows later; do not delete hosted rows without approval |
| D2 | Dealer onboarding policy | Settings > Onboarding **and** Command Centre > Onboarding (same component `AdminSettingsOnboarding`) | `system_settings.onboarding_policy` | registration flow | Settings > Onboarding | remove the Command Centre copy after confirming no workflow depends on it |
| D3 | Public promotions | Content Studio banners/campaigns vs Ad Manager (`ad_slots`) vs Featured Vehicles campaigns vs Broadcast | `cms_*`, `ad_slots`, `featured_vehicle_campaigns`, announcements | Ad Manager and Featured only (CMS banners have none) | Ad Manager for placements, Featured Vehicles for vehicles, Broadcast for messages | retire or hide Content Studio banners/campaigns once confirmed unused |
| D4 | Footer content | Settings > Branding footer fields (`branding.footerDescription/Copyright/colours`) vs hardcoded live footer | branding vs code | none (inert) | one typed footer config | connect footer to config (spec §3) |
| D5 | Support contact | Settings > General saved values vs hardcoded addresses in legal/footer/dealer pages | `platform_config` vs code | now the footer only | `platform_config.support_*` | extend to Legal and dealer package link |
| D6 | Public navigation | `platform_config.navigation` (admin) vs `navConfig.ts` (code) vs hardcoded footer links | config vs code | Navbar only | navigation registry for header; footer link set to reuse it | footer to reuse registry |
| D7 | Vehicle categories | four code copies | code | public filters | one canonical config | consolidate |
| D8 | Site look | Settings > Branding vs Site Designs vs Theme Studio per-browser value vs superadmin studios (`vxp`, `xos`) | branding, design versions, localStorage | theme | Site Designs for publishing, Settings > Branding for assets | document precedence (server branding wins over per-browser value, per `layout/Footer.tsx`) |
| D9 | Unmounted admin studios | `/admin/cms`, `/admin/config` reachable by URL only; many superadmin studios | various | CMS and config mostly none | linked from Public Platform | decide per studio |
| D10 | Content pages | Content Studio pages vs code-only About/How it works/Legal | `cms_pages` vs code | none for CMS | Content Studio, via a public page route | spec §3 |

Dependencies for every removal: admin route table, `AdminRouteInventory` snapshot test, `AdminSidebarOrganization` test, backend consumers listed above.

## Phase B update (2026-12-16)

| ID | Outcome |
|---|---|
| D1 six duplicate settings keys | Investigated (see `SLICE-5-SETTINGS-DUPLICATE-KEYS-INVESTIGATION.md`). No change. Three pairs have diverged hosted values. Nothing deleted. |
| D2 onboarding in two locations | **Resolved locally**: the editor is mounted only in Settings > Onboarding; Command Centre tab is a pointer. Same store, same owner-only write. |
| Footer (five implementations) | Two mounted footers now share one config; two unmounted legacy components and their Branding fields remain inert; auth footer intentionally minimal. |
| Support contact (Settings > General vs new public config fields) | New public-config fields removed; contact lives only in the footer document; Settings > General fields are legacy. |
| Body-type lists | One canonical source; inconsistencies documented, not changed. |

## Phase B.1 update (2026-12-16)
| Duplicate | State |
|---|---|
| Onboarding editor in two places | Resolved; verified in a browser (one editable control; Command Centre = pointer). |
| Footer: Settings > Branding fields, Settings > General support fields, new footer editor | Canonical = Public Platform > Footer. Legacy fields kept, marked with notices (`legacy-footer-notice`, `legacy-support-contact-notice`). |
| Six `platform_config`/`system_settings` pairs | Unresolved, no consumers for the `system_settings` copies (D-06). |
