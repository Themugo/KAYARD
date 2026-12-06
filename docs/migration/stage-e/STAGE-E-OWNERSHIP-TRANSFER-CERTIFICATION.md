# Ownership Transfer — Certification Record
Date: 2026-12-06 · Base: branch r18-mobile-nav-closure-v2 @ ec490256 · Nothing staged, committed, pushed or deployed · All evidence from a DISPOSABLE local stack (PostgreSQL 16 + PostgREST + the real Express backend + Vite + Chromium). Hosted Supabase was not touched.
**Status: TESTED for garage/workshop and inspection company. Dealer business: NOT STARTED (BLOCKED on DEC-B2). Not CERTIFIED.**

Implementation: migration `20261208110000` (tables `business_ownership_transfers`, append-only `..._events`; RLS on, no client access; SECURITY DEFINER functions initiate/complete/close granted to service_role only; row-locked; 7-day expiry; one pending per business), `businessOwnershipTransfer.service.js`, `/api/business-ownership`, UI `/account/ownership`.

Live J9 (38/38): non-owner, missing/wrong step-up, anonymous, ineligible recipients (unverified, unknown, admin, superadmin, owner of the other model) all refused (unknown/ineligible give the same 422); duplicate open transfer 409; wrong acceptor and owner self-accept refused; concurrent double-accept → exactly 200+409; atomic ownership move; previous owner 403 afterwards; data preserved; audit and append-only history; expiry 410; decline; cancel; suspended business 409; malformed id 404.
Browser T4–T11 (390px): wrong password refused with visible message and no change; correct request creates a pending transfer while the owner stays owner; recipient sees the offer and accepts; ownership moves; old owner 403, new owner allowed; admin directory shows the new owner. Browser run found the page 404 under a stale dev server — resolved by restart; the `knownRoutes` entry for `/account/ownership` was added (route is also in the known-route list).

**Open:** dealer ownership (dealer = user account; needs a model decision), exceptional/admin-assisted transfer review (DEC-B3), no vitest for the page yet, verified at 390px only.

## Second-pass addendum (2026-12-06)
Added: vitest for the page (4 tests: anonymous, password-gated initiate, server error shown, accept needs password); the page renders at all six viewports for personal, dealer, garage and inspection personas; `/account/ownership` added to the known-route list. Re-verified on a fresh DB replay including the six new migrations: J9 38/38. **Dealer transfer: BLOCKED on DEC-B2** — two options with migration impact, identity, listings, staff, audit, RLS and backward compatibility are in STAGE-E-DEALER-OWNERSHIP-DESIGN-OPTIONS.md; nothing structural was built. Garage and inspection transfer unchanged.
