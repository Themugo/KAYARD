# Hardcoded public content register (2026-12-16)

Categories: **C1** admin-manageable content, **C2** admin-manageable business configuration, **C3** developer-controlled technical, **C4** system-generated. Scope: files read in the public surfaces listed in the inventory; this is not an exhaustive per-string scan of the repository (UNVERIFIED for strings not listed). Recommended location is always the single Public Platform area (`/admin/public-platform`), which links to the owning screen.

| # | File / location | Controls | Public | Cat. | Managed today | Recommended | API / DB change | Security / validation |
|---|---|---|---|---|---|---|---|---|
| H1 | `App.tsx` live `<footer>`: nav links, legal links, copyright, tagline "Vehicle marketplace · Kenya" | footer content | yes | C1 | none | typed footer config (links from the navigation registry, text fields length-limited) | extend `platform_config` or a typed footer record | link targets must come from a registry, never free URLs; sanitise text |
| H2 | `App.tsx` footer duplicate "Escrow Services" link | defect | yes | C1 | none | remove duplicate | none | none |
| H3 | `components/Footer.tsx`, `layout/Footer.tsx` | unmounted duplicate footers | no | n/a | branding footer fields | decide: remove (after dependency check) or mount | none | none |
| H4 | `pages/LegalPage.tsx` Terms, Privacy, support email, `UPDATED` date | legal copy | yes | C1 (reviewed) | none | versioned legal documents with draft > review > publish by superadmin | `legal_documents` with versions and approver | legal review workflow required |
| H5 | `pages/InfoPages.tsx` About, How it works steps, trust items | information pages | yes | C1 | none (Content Studio pages are unused) | connect the Content Studio published-page route to these slugs, with code fallback | none (tables exist) | render with the existing sanitiser; reject script/HTML |
| H6 | body-type lists in `FilterSidebar.tsx`, `GlobalSearchSection.tsx`, `MobileFilterDrawer.jsx`, `types/index.ts` | vehicle categories | yes | C2 | none | one canonical list (config), consumed by all four | typed category config | must remain a closed enum for listing validation |
| H7 | `VehicleMarketplace.tsx` sort options | sort options | yes | C2 | none | one typed list | none | allow-list of server sort keys |
| H8 | `VehicleMarketplace.tsx` homepage sections and shortcut descriptions ("Discover your next vehicle", etc.) | homepage copy | yes | C1 | none | typed homepage section registry | extend `platform_config` | length limits, plain text |
| H9 | `PremiumHero.tsx` TRUST items, eyebrow and fallbacks | hero copy | yes | C1 | hero editor controls headline/eyebrow; TRUST list in code | hero editor field for trust items | extend `heroPresentation` | plain text |
| H10 | `navigation/navConfig.ts` labels and hrefs | navigation structure | yes | C3/C1 | order/visibility only | keep structure in code; allow label overrides | optional | labels plain text; destinations stay allow-listed |
| H11 | `index.html` title, description, Open Graph, JSON-LD | SEO and structured data | yes | C3 (protected) | none | keep code-controlled; optionally per-page overrides | none | canonical and structured data integrity |
| H12 | `utils/seoMeta.ts` `SITE_ORIGIN`, route descriptions | SEO | yes | C3 | none | same as H11 | none | same |
| H13 | `utils/pageTitle.ts` | page titles | yes | C3 | none | same as H11 | none | same |
| H14 | `pages/admin/AdminSettings.jsx` DEFAULTS (`support@kayard.co.ke`, phone `254700100200`) | default contact shown in the admin form | admin | C1 | Settings > General | remove placeholder phone default | none | do not publish placeholder numbers |
| H15 | `pages/dealer/components/DealerPackageTab.jsx` `plans@kayard.co.ke` mailto | enterprise enquiry contact | dealer-facing | C1 | none | use support contact config or a plan-enquiry field | none | none |
| H16 | `backend/services/email.service.js`, `pdfService.js` | customer email and PDF text, footer | yes | C1 | none (`communication_templates` exists, consumer UNVERIFIED) | route wording through templates with a variable allow-list | verify template consumer first | never expose provider credentials |
| H17 | `src/context/BrandingContext.tsx` brand constants and `config/brand.ts` | brand identity | yes | C3 | via branding | keep KAYARD.KE / Kayard Motor Hub constants in code | none | identity is not freely editable |
| H18 | `TopNoticeStrip.tsx` aria labels and "Pause notices" | UI strings | yes | C3 | none | keep | none | none |
| H19 | `SupportFAQ.tsx` fallback FAQs | support content | yes | C1 | `cms_faqs` (empty) | seed and manage via Content Studio | none | sanitiser on render |
| H20 | system values: listing counts, prices, statuses, transaction references, timestamps | derived data | yes | C4 | n/a | leave dynamic | none | none |

## C3 (must stay in code)
Security constants, RLS/permission rules, API contracts, `kayard_*` identifiers, headers, localStorage keys, M-Pesa and provider credentials (never public settings), canonical URL/structured data.

## Limits
Strings inside every component, email template and PDF were not individually enumerated. The register lists the public-impact sources found by reading and targeted searches. Anything not listed is UNVERIFIED rather than assumed clean.

## Phase B update (2026-12-16)

| Item | Status |
|---|---|
| About and How it works copy (was H-about) | Moved to `public_content_documents` with the original copy as built-in default; editable via Admin > Public Platform. Wording preserved verbatim (test-locked against `baseline/InfoPages.original.tsx.txt`). |
| Inline homepage footer (links, legal links, copyright, description) | Moved to the footer document; `App.tsx` carries no footer text. |
| Mini-footer in About/How it works | Reads the footer document (compact variant). |
| Body-type option lists (4 + 2 inline) | Single module `src/config/vehicleBodyTypes.ts`. |
| Terms and Privacy | Still code (`LegalPage.tsx`), byte-locked; proposal in `LEGAL-PAGES-INVENTORY-AND-PROPOSAL.md`. |
| Footer contact | Empty by default; owner confirmation pending. |

## Phase B.1 update (2026-12-16)
No new hardcoded public content added. Footer defaults changed only by the disclosed duplicate removals (D-03). Body-type synonym groups live in one backend module and one frontend module (contract-tested). Still hardcoded: H4, H7-H13, H15, H16, H19 (see PHASE-B1-ACCEPTANCE-AUDIT.md section 2).
