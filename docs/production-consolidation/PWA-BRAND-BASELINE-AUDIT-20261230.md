# PWA baseline and brand audit (Stage 1) with emblem proposal (Stage 2) — 2026-12-30

Scope followed: audit first; no production brand asset was replaced; the service worker was not touched or registered.

## Baseline findings (verified in the repo)

| # | Finding | Evidence |
|---|---|---|
| P1 | Manifest declares each icon as `"any maskable"` (192, 512). Standard and maskable must be separate files | `public/manifest.webmanifest` |
| P2 | `apple-touch-icon` points at the 192px icon; Apple expects 180 | `index.html` |
| P3 | Theme colour mismatch: manifest `#0A3340`, `index.html` `#073B46` | both files |
| P4 | `screenshots` is an empty array | manifest |
| P5 | `orientation: portrait-primary` forces portrait on desktop installs | manifest |
| P6 | Organization JSON-LD logo is the 64px favicon | `index.html` |
| P7 | Only 32 and 64 PNG favicons; no 16/48, no SVG favicon | `index.html`, `public/branding` |
| P8 | `AppInstallPrompt` exists but is **not mounted anywhere**; it has no dismissal memory, no iOS instructions, no `appinstalled` handling | `src/components/features/common/AppInstallPrompt.tsx` |
| P9 | The app never registers a service worker; `releaseWatcher` only inspects/unregisters existing registrations. `public/sw.js` exists with `no-cache` headers in `vercel.json` | `src/utils/releaseWatcher.ts`, `vercel.json` |
| P10 | `pwa-mobile-contract` validator asserts the old "Slate Teal" chrome and fails | validator |
| Good | Shortcuts (Browse Cars, Live Auctions, Sell Your Car), `launch_handler`, 1200×630 `opengraph.jpg`, server-rendered vehicle metadata exist | repo |

## Service worker decision
**Registration stays off.** The documented history includes a worker-replacement race; its multi-tab, update, rollback and offline behaviours need real-device verification that cannot be done here. Independent branding/manifest/install work does not depend on it. A prerequisite is a reviewed test plan for items 1–10 of Part 8 on real devices.

## Brand asset audit
Official palette extracted from `public/branding/kayard-ke-logo.png`: navy `#021F3E`, teal `#027070`, red `#FF0000`. The supplied concept board states `#06304E / #00A99D / #E10600`; these differ. The proposal uses the **extracted** values; swapping is one line in `scripts/emblem_geometry.py`. Decision needed. Existing wordmark untouched.

## Emblem proposal (Stage 2) — built, **not adopted**
Location: `public/branding/proposed/` (not referenced by `index.html`, manifest or sw). Regenerate: `python3 scripts/generate-brand-emblem-proposal.py` (needs `rsvg-convert`, Pillow not required).
Contents: master/flat SVG, single-colour navy, black, white-reversed (true transparent cut-outs), 2048 and 512 PNG, small-size optical SVG with 16/32/48 favicons, `icons/` any 192/512, maskable 192/512 (emblem at 62% of canvas for the safe zone), Apple touch 180, 96px badge, horizontal/stacked/slogan lockup SVGs.
Honest limits: hand-built geometry (original, not traced from the AI board); lockup text is live text with a font stack, **not outlined** and does not use the official wordmark artwork; no trademark/similarity search was possible here; no device or Lighthouse testing; the K reading is subtle and needs design review; small favicons are legible as a wheel but the road detail is minimal at 16px.

## Not done
Stages 3–9 of the PWA plan (wiring assets, manifest rewrite, social previews, install UX, release/notification integration, device tests) are **not started** and need approval of the emblem and palette first.

## Proposed order after approval
1. Approve emblem + palette. 2. Generate production icon family and wire manifest/index (separate maskable entries, 180 Apple icon, aligned theme colour, drop forced orientation). 3. Update the `pwa-mobile-contract` validator to the approved palette. 4. Social images and Organization logo. 5. Mount and fix `AppInstallPrompt` (iOS instructions, dismissal, `appinstalled`). 6. Device test plan, then decide SW registration.
