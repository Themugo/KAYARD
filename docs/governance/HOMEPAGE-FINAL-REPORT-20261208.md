# KAYARD KE — final homepage hero, universal photograph fit and rotation controls (local work, 7 Dec 2026)

Status labels: IMPLEMENTED / TESTED-PASS / TESTED-FAIL / NOT-TESTED / NEEDS-APPROVAL / VERIFIED-IN-PRODUCTION (none).
Nothing was committed, pushed, deployed or applied to the hosted database. No migration was needed.

## 1. Baseline
Branch `feat/dealer-onboarding-governance-20261207`, HEAD `2539425d8` ("governance slice 3: private draft inventory…"), working tree clean at the start (device read). The device link dropped afterwards, so this work was done on the cloud copy and is delivered as files.
Workstreams preserved: governance Slices 1-3, admin permissions, Featured Campaigns (table, lifecycle, history, public `/current` endpoint untouched), site designs, recovery work. No backend campaign code or schema was changed.

## 2. What existed (audit)
- One hero component (`PremiumHero.tsx` + `premium-hero-showcase.css`), fed by `VehicleMarketplace.tsx` with source precedence campaign → featured/selected inventory → (opt-in) showcase (`heroSelection.ts`). Single-vehicle slides.
- Campaigns: `featured_vehicle_campaigns` (starts_at, ends_at, display_order, paused) + append-only history; public `/current` returns ordered, eligible `carIds` (active, unpaused, car `available`).
- Rotation: `rotationSeconds` already persisted in `platform_config.hero_presentation`, validated server-side (3-60 s, 0 = off).
- Conflicts with the approved design: SVG curve "veil", blurred copy of the photo behind it, hard-edged boxes on the photo, a scrim over the photo, details laid over the photograph, fixed 1200x720 sizing assumptions, ratio clamp 0.6-3.

## 3. Implemented
**Hero (IMPLEMENTED; TESTED-PASS in Chromium, see §6)**
- Seamless deep-navy → dark-teal band; no curve, divider, veil, blurred environment, frame, border, card, scrim or card around the photograph. `object-fit: contain` only; no filter/transform on the image.
- Desktop/tablet: copy | featured details | the vehicle's original photograph, flush to the right edge; trust indicators visible. Phone: compact copy (trust blocks hidden), photograph at its own proportion, details row (label · title · dealer left, price · View Listing right), 2x2 quick actions, then the existing category strip. Separate tablet rule set.
- The photograph box takes its measured aspect ratio (`--kk-ratio`, 0.4-4) and a height cap, so there are no bars and no cropping for portrait, square, wide, bus/lorry/tractor-unit proportions. Very wide photos (>= 2:1) get more of the band (`data-photo-shape="wide"`). Tonal blend is limited to the photograph's left 4% (`--kk-edge-blend`, set 0% to remove).
- Controlled content: label, price (shown only when the record has a valid one), title (2-line clamp), dealer/seller name (1-line clamp, `businessName` else `sellerName`, nothing invented), View Listing. Stored values are never truncated.
- Hero image stays eager / high priority; arrows/dots only when more than one vehicle; reduced-motion respected.

**Rotation settings (IMPLEMENTED, no migration)** — stored with the existing validated hero presentation config, so they persist server-side and apply to all visitors:
- `rotationEnabled` (switch off without losing duration or campaigns), `rotationMode` = auto | manual | single, with `rotationSeconds` unchanged (slide duration). Server validator rejects invalid values. `single` shows only the first eligible vehicle in campaign display order.
- Eligibility, order, start/end, pause and history are untouched: they remain exclusively in the Featured Campaigns backend. The browser timer only cycles through what the server returned.
- Admin: new controls in Homepage → Hero settings; read-only rotation summary on Featured Vehicles (mode, duration, active / scheduled / paused counts, vehicle shown first). Existing admin permission and audit paths are reused (hero settings save through the existing admin config route).

## 4. Tests executed (all LOCAL-RUN)
| Check | Result |
|---|---|
| `tsc --noEmit` | exit 0 |
| Full frontend Vitest (255 files, 2,263 tests; stack stopped) | 254 files pass; 1 file failed (`darkThemeLayer`: generated dark-theme CSS out of date after the new admin classes) — regenerated, re-run 2/2 pass. Not re-run end to end afterwards |
| Hero design-pin tests rewritten to the approved design (they pinned the superseded curve/blur composition) | PASS; now also assert no veil, no blur, no `cover`, no mask, no scrim |
| New: rotation normalisation, validator (mode/enabled/duration), admin summary | PASS |
| Backend `heroPresentationValidation` (vitest) | 12/12 PASS |
| Validators: hero-admin-control, hero-mobile-assets, home-hero-premium (13/13, check text updated), homepage-compact-layout (10/10, two checks updated), compact-polish, convergence | PASS |
| Image-fit matrix: 13 photographs x 14 widths (320-1920) x 2 content states = 364 cases | 364/364 PASS after one fix (first run 42 failures: box wider than photo; fixed by sizing the box from the ratio) |
| Real homepage (local API, dev server) at 1440 / 820 / 390 | hero renders, no horizontal overflow, campaign vehicle shown |
The matrix checks: box ratio equals natural ratio, contain, no filter/transform/mask, no overflow, no overlap of copy/trust/details/photo/tiles, trust hidden on phones and shown on tablet+desktop.

## 5. Photograph fixtures (honest labels)
Real: two Mazda photographs (692x325). SYNTHETIC (generated, magenta border so any crop is visible): hatchback 320x240, sedan 640x480, SUV 1024x768, pickup 1280x720, van 1600x900, minibus 1920x1080, portrait 800x1000, square, bus 2400x700, lorry 3000x900, tractor unit 2000x1000; red/blue 1200x800 and 1600x700 stills. **Real photographs of each category (hatchback…tractor unit) have NOT been tested** — only synthetic stand-ins; please supply real ones.
Screenshots: `docs/testing/evidence/hero-final/` (real, synthetic-bus, synthetic-portrait at 14 widths).

## 6. Not tested / limits
- NOT-TESTED: automatic rotation timing in a real browser over time, tab-inactivity, campaign expiry/pause while displayed, multiple concurrent visitors, failed-image fallback in the rotating hero beyond the existing unit test, admin save round trip with a real admin session, unauthorised-user rejection for hero settings (existing route unchanged; not re-run), short-height viewports, accessibility audit (axe), Lighthouse/performance.
- NOT-TESTED: marketplace regression journeys (search, filters, saved, compare, auctions, messaging, Sell Vehicle, services, escrow, support) beyond the full Vitest suite and the home render. Backend Jest suite not re-run for this change (no backend logic changed except the hero validator, whose tests pass).
- On the local homepage the featured test vehicle has no loadable image (404), so the hero showed the neutral fallback visual; this is test data, not a layout defect, but the empty-image state is tall on desktop.
- The mockup's category chips sit in a separate strip below the hero (existing); the visual match to the mint band is close but not pixel-identical. Mockup fidelity (Gate A) needs your visual review.
- The test tree differs from the cloud copy in three dealer test files (`DealerTeamRolesPanel`, `DealerWorkflowWrites`, `StaffEmployment`); those are NOT part of this delivery and were not touched.

## 7. Launch readiness (target 8 Dec 2026)
Not certified. Cosmetic: tall empty stage when a hero photo fails; tablet photograph is modest in size. Potential blockers to confirm before promotion: items under "Not tested" above, plus the open governance items (Slice 2/3 migrations not applied to hosted, hosted DB not certified) and anything payment/escrow-related, which was not touched or verified here. No production claim is made.

## 8. Deployment procedure (needs your approval; nothing done)
1. Commit these files on a branch and push; 2. build the frontend preview (`npm run build`), review desktop/tablet/phone with real photographs; 3. in Homepage → Hero settings choose rotation mode/duration (saves through the existing admin route; no migration); 4. deploy web only after your sign-off. Rollback: revert the commit (no DB changes).


## Addendum 2026-12-08 - corrections "no boxed vehicle" and "compact two-side composition"

Implemented (LOCAL-RUN, screenshots in docs/testing/evidence/hero-final/, 14 widths x 3 fixtures):
- Photograph has no border, frame, card, shadow, filter or overlay. Its outer edge fades into the hero background with a soft alpha mask on the picture box only; the image itself stays object-fit: contain, unfiltered, untransformed. The faded outer margin is part of the image box, so very light photo edges are softened visually (the file is unchanged).
- Two zones from 768px: promo (eyebrow, heading, lead, trust) left; label, price, title, dealer, View Vehicle, position and prev/next controls grouped with the photo on the right. Phone: promo, then photo with details directly beneath, then 2x2 tiles; trust indicators hidden on phones.
- Hero height reduced (1440: promo+vehicle ~300px, tiles directly below; no fixed heights). Tablet has its own rule set (768-899).
- Matrix: 364/364 cases (14 widths x 26 fixtures) - no horizontal overflow, no overlap, photo whole, no visible box styling.
- vitest hero/admin/heroExtras 53/53; typecheck 0; validators 13/13 and 10/10; dark-theme test passes.

Honest limits: fixtures other than the Mazda photos are synthetic placeholders, not real bus/lorry/van photographs; very wide or portrait photos render smaller or taller by design. NOT-TESTED: rotation timing in a real browser, admin save round trip against the hosted DB, accessibility audit, performance, real photographs of each vehicle category, production. Not verified in production; market readiness is not claimed.
