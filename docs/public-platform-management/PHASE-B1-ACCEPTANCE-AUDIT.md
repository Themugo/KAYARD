# Public Platform Management acceptance audit (Phase B.1, 2026-12-16)

**Not fully centralised.** Public Platform Management is a hub plus three new managed documents (About, How it works, Footer). It routes administrators to the single canonical screen for each domain; it does not yet manage every public item. Classification scale: **1 Completed, 2 Partially completed, 3 Not implemented, 4 Developer-controlled by design, 5 Awaiting owner approval.**

"B.1 evidence" says what was actually exercised in this phase. Entries marked *Phase A code audit* were classified `live` from code and route inspection in the earlier audit and were **not** re-driven end to end in a browser during B.1.

## 1. Registry entries (36)
| Group | Entry | Registry status | Class | B.1 evidence / remaining gap |
|---|---|---|---|---|
| Overview | Command Centre, Public traffic, Design preview | live | 1 | Phase A code audit. Route registration checked by `validate-admin-navigation-page-coverage` (38/38). |
| Homepage | Hero slides, Featured vehicles | live | 1 | Phase A code audit; hero is protected (approved homepage preserved). |
| Homepage | Section order and visibility | code-only | 4 | No admin control; candidate for a typed section registry (needs owner approval to touch the approved homepage). |
| Navigation | Header navigation | live | 1 | Phase A code audit. |
| Navigation | Footer | live | 1 | **VERIFIED**: journey 54 (API), 55 and 57 (browser): edit, preview, publish; 12 unique links all resolve; compact footer shares the config. |
| Navigation | Legacy footer fields (Settings > Branding) | inert | 2 | Fields still written, read only by two unmounted/legacy footers. Notice with link to the canonical editor added (journey 57). Retirement = owner decision D-05. |
| Navigation | Legacy support email/phone (Settings > General) | inert | 2 | `supportEmail`/`supportPhone` removed from public allow-list; notice added. Values still stored; retirement = D-01/D-06. |
| Marketplace | Listing policy, Moderation | live | 1 | Phase A code audit. |
| Marketplace | Reference and vehicle master data | partial | 2 | Body types now one module with display/identifier split; other lists (makes, colours, fuels) not centralised. |
| Services | Dealer onboarding policy | live | 1 | **VERIFIED in browser** (journey 57): single editor under Settings > Onboarding, Command Centre shows only a pointer, one-time-approval statement exact. Backend read/enforcement covered by journey 53 and `onboardingPolicy` tests. |
| Services | Paperwork, Inspections, Auctions, Customer support | live | 1 | Phase A code audit. |
| Content | FAQs | live | 1 | Phase A code audit. Fallback FAQs in `SupportFAQ.tsx` remain code (H19). |
| Content | About page, How it works page | live | 1 | **VERIFIED**: journey 54 (41 checks: draft/preview/publish/unpublish/revisions/cache/authorisation/data exposure), journey 55. Defaults equal baseline copy (`publicContent.test.tsx` byte-compares against stored originals). |
| Content | Content Studio pages | inert | 3 | No public page reads `cms_pages`; connecting it was replaced by the typed store for the three pages above. Remaining pages not implemented. |
| Content | Terms and Privacy | code-only | 5 | Locked to original text; managed legal workflow awaits legal approval (D-09). |
| Marketing | Notice ticker/ad slots, Broadcast | live | 1 | Phase A code audit. |
| Marketing | Content Studio banners and campaigns | inert | 3 | Admin saves data that no public component reads. |
| SEO | Page titles, descriptions, structured data | code-only | 4 | Protected in code by design (H11-H13). |
| SEO | Sitemaps and social previews | live | 1 | Phase A code audit. |
| Forms | Communications | live | 1 | Phase A code audit. |
| Branding | Logo/colours/fonts, Site designs | live | 1 | Footer logo issue investigated and fixed (see section 8). |
| Availability | Maintenance, Marketplace pause flags | live | 1 | Phase A code audit. |
| Publishing | Design publishing, Audit log | live | 1 | Phase A code audit. |
| Publishing | Content Studio revisions and rollback | partial | 2 | The new typed store has append-only revisions and unpublish; Content Studio revisions are not wired to public pages. |

Counts (36 entries): Completed 27; Partially completed 4; Not implemented 2; Developer-controlled 2; Awaiting owner approval 1. Of the 27 Completed, 4 were verified end to end in B.1 (footer, About, How it works, dealer onboarding); the other 23 rest on the Phase A code inspection and automated tests only.

## 2. Remaining hardcoded public items
Still in code (HARDCODED-CONTENT-REGISTER.md): homepage section copy and shortcuts (H8), hero TRUST items (H9), header navigation labels (H10), SEO/meta/page titles (H11-H13), enterprise-plan contact `plans@kayard.co.ke` (H15), customer email/PDF templates (H16), brand constants (H17, by design), fallback FAQs (H19), Terms and Privacy (H4), sort options (H7).

## 3. Duplicate admin controls
- Dealer onboarding: **resolved**, one editor (Settings > Onboarding); the Command Centre module is a pointer.
- Footer: canonical editor is Public Platform > Footer. **Still present:** Settings > Branding footer fields and Settings > General support fields (inert, flagged with notices).
- Six duplicated `platform_config`/`system_settings` keys: **unresolved**; see SLICE-5 investigation (no consumers found for the `system_settings` copies).

## 4. Recorded-only configuration
`allowGuestBrowsing`, `requireDealerApproval`, `escrowReleaseDays`, `bidCommitmentPct` are accepted and stored but enforced by no code (`RECORDED_ONLY_SETTINGS`). `platformName` is exposed but brand text is code-fixed. `maxListingImages` is enforced by `effectiveMaxListingImages()` with a hard ceiling of 20.

## 5. Unconnected CMS features
Content Studio pages, banners, campaigns and versions (see section 1). `communication_templates` consumer unverified (H16).

## 6. Public components with no management source
Homepage sections, TRUST strip, nav labels, SEO text, legal pages, fallback FAQs (section 2).

## 7. Management screens outside the central navigation
None found without a registry entry or sidebar link: every sidebar destination (38) maps to a registered admin page (validator). Settings tabs are reachable through the Settings page and now deep-link with `?tab=`.

## 8. Findings fixed during B.1
- Footer: duplicate destinations removed and now rejected by schema; custom logos are shown on a white plate so dark artwork stays visible on the navy footer (hosted has a custom Cloudinary logo, which reproduced a near-invisible footer logo locally).
- Body types: Wagon / Station Wagon synonym handled (filters, display); Truck/Pickup left separate pending D-07; stored identifiers untouched.
- Validators stale after Phase B were updated to the new structure, not weakened (list in IMPLEMENTATION-AND-TEST-REPORT.md).
- Rollback script was not idempotent on second run; fixed.
