# Central Public Platform Management: specification (2026-12-16)

Principle: **one index, many specialist editors, one source of truth per setting.** The index (`/admin/public-platform`) already exists (this change); it never duplicates a control. New typed editors are added only where the audit found a public element with no management path, and each one gets its own validated schema (no generic key/value store).

## 1. Navigation and permissions
- One sidebar entry **Public Platform** (Marketplace group) opening `/admin/public-platform`, gated `admin` and `superadmin` (`ADMIN_ROLE_ONLY`, `AuthContext` map). The page is read-only; every linked screen keeps its own server authorization, so a visibility link is never access control.
- Twelve groups, in order: Overview, Homepage, Navigation and Footer, Marketplace Configuration, Services and Features, Content and Information Pages, Marketing and Promotions, SEO and Metadata, Forms and Communication, Appearance and Branding, Feature Availability, Publishing and History. Source: `src/config/publicPlatformRegistry.ts`, covered by tests that every link resolves to a real route.
- Publishing roles: today `allowRoles("admin","superadmin")` (the CMS role names editor/publisher/creator are not roles in this platform). Legal documents: superadmin publish only.

## 2. Canonical sources of truth
| Domain | Store (typed) | Public read | Write API |
|---|---|---|---|
| Branding, navigation state, support contact, hero | `platform_config` columns/JSON | `GET /api/admin/public/config` (field allow-list) | `PUT /api/admin/config` (MANAGE_SETTINGS, audited) |
| Policies (onboarding, paperwork, listing, maintenance) | `system_settings` keys | via feature endpoints | `/api/admin/settings/*` |
| Promotions | `ad_slots`, `featured_vehicle_campaigns`, announcements | existing endpoints | existing |
| Information pages, FAQs | `cms_pages`, `cms_faqs`, `cms_contents` | `GET /api/cms/pages/s/:slug` (published only) | `/api/cms/*` (staff) |
| Footer, categories, sorting, homepage sections (new) | typed config in `platform_config` (one JSON column per domain, validated by a Zod schema) | public config allow-list | existing config PUT, new schema |
| Legal documents (new) | `legal_documents` versions table | public GET of the latest published version | superadmin publish with approver and timestamp |

Excluded from public config forever: provider credentials, bank, fees, commission, reconciliation, escrow rules (allow-list test enforces this).

## 3. Implementation order (each step: local, disposable DB, tests, no hosted change)
1. **Done:** index page, registry, support contact exposed and shown in the footer.
2. Public page route reading published `cms_pages` by slug (About, How it works) with code fallback; render through the existing sanitiser.
3. Typed footer config; delete the two unmounted Footer components after dependency check; remove the duplicate escrow link.
4. One canonical category and sort config consumed by the four filter surfaces.
5. Legal documents with versions, review state and rollback.
6. Retire duplicated controls (D2, D3) after verification.

## 4. Draft, preview and publishing
Site designs already provide draft > preview (`DesignPreviewBanner`) > publish. Content Studio pages have draft/publish/schedule/rollback endpoints. Every new typed config follows the same model: `draft` JSON, `published` JSON, `version`, `updated_by`, `published_at`; publish is one transaction; a failed publish leaves `published` unchanged; public reads use `published` only and are cached with explicit invalidation on publish (TTL fallback 300 s, as for admin stats).

## 5. Safety
Plain-text fields with length limits; no HTML except through the existing sanitiser; link targets from an allow-listed registry; URLs `https` only; hiding something never replaces server authorization; audit every publish (actor, time, before/after).

## Phase B update (2026-12-16): implemented CMS architecture

`cms_pages` cannot separate draft from published (one `content`, one status, and no public route reads it), so it was not used. A dedicated typed store was added: `public_content_documents` + append-only `public_content_revisions`, with strict server schemas (`backend/schemas/publicContent.schema.js`), compare-and-swap drafts, publish-time re-validation, audit entries and cache invalidation. The admin editor lives in the existing `/admin/public-platform` route (`?edit=`). Public routes read the published copy only and fall back to built-in defaults. Next candidates for the same mechanism: FAQs/support copy and legal pages (with the stricter approval workflow in the legal proposal).

## Phase B.1 update (2026-12-16)
Footer schema invariant added: a destination may be linked only once anywhere in the footer. Body-type vocabulary: identifiers and display labels are separate; synonym groups (`station-wagon` enabled, `pickup-truck` disabled) live in `backend/utils/bodyTypeAliases.js` and `src/config/vehicleBodyTypes.ts` and are checked to be identical by test. Acceptance classification: PHASE-B1-ACCEPTANCE-AUDIT.md.
