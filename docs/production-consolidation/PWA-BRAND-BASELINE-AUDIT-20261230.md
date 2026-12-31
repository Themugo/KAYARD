# PWA baseline and brand audit (Stage 1) with emblem proposal (Stage 2) — 2026-12-30

Scope followed: audit first; no production brand asset was replaced; the service worker was not touched or registered.

## Baseline findings (verified in the repo)

| # | Finding | Evidence |
|---|---|---|
| P1 (fixed) | Manifest declares each icon as `"any maskable"` (192, 512). Standard and maskable must be separate files | `public/manifest.webmanifest` |
| P2 (fixed) | `apple-touch-icon` points at the 192px icon; Apple expects 180 | `index.html` |
| P3 (fixed) | Theme colour mismatch: manifest `#0A3340`, `index.html` `#073B46` | both files |
| P4 (removed empty key) | `screenshots` is an empty array | manifest |
| P5 (fixed) | `orientation: portrait-primary` forces portrait on desktop installs | manifest |
| P6 (fixed) | Organization JSON-LD logo is the 64px favicon | `index.html` |
| P7 (fixed) | Only 32 and 64 PNG favicons; no 16/48, no SVG favicon | `index.html`, `public/branding` |
| P8 (fixed) | `AppInstallPrompt` exists but is **not mounted anywhere**; it has no dismissal memory, no iOS instructions, no `appinstalled` handling | `src/components/features/common/AppInstallPrompt.tsx` |
| P9 | The app never registers a service worker; `releaseWatcher` only inspects/unregisters existing registrations. `public/sw.js` exists with `no-cache` headers in `vercel.json` | `src/utils/releaseWatcher.ts`, `vercel.json` |
| P10 (fixed) | `pwa-mobile-contract` validator asserts the old "Slate Teal" chrome and fails | validator |
| Good | Shortcuts (Browse Cars, Live Auctions, Sell Your Car), `launch_handler`, 1200×630 `opengraph.jpg`, server-rendered vehicle metadata exist | repo |

## Service worker decision
**Registration stays off.** The documented history includes a worker-replacement race; its multi-tab, update, rollback and offline behaviours need real-device verification that cannot be done here. Independent branding/manifest/install work does not depend on it. A prerequisite is a reviewed test plan for items 1–10 of Part 8 on real devices.

## Wiring completed (approved by the owner on 2026-12-30)
Decision: use the original brand palette. Emblem colours are the repository's canonical tokens (navy `#0A3340`, Classic Teal `#13B8A6`, hub `#176B87`) plus the red already present in the official logo (`#FF0000`). The wordmark files are untouched.

| Item | Change |
|---|---|
| Icons | `public/icons/icon-192|512.png` (any) now carry the emblem; new `maskable-192|512.png` (emblem at 62% of canvas; farthest drawn pixel measured at 0.57 of half-width, limit 0.80), `apple-touch-icon-180.png`, `badge-72.png/svg`. Names used by `sw.js` and the backend push adapter are unchanged. |
| Favicons | 16/32/48/64 PNG + `favicon.svg` (optical small-size variant). |
| Manifest | four separate icon entries (any / maskable), `orientation` lock removed, empty `screenshots` removed (no genuine screenshots exist yet), theme colour `#0A3340` in both manifest and `index.html`. Shortcuts untouched. |
| index.html | Apple icon 180, 16/32/48 + SVG favicon links, Organization logo now `/icons/icon-512.png`. |
| Install prompt | `AppInstallPrompt` rewritten (same component, now mounted once in `App.tsx`, hidden in private workspaces): `beforeinstallprompt`, `appinstalled`, 14-day dismissal memory, hidden when already installed, iOS Safari manual steps (no false install claim), keyboard-accessible buttons, 7 unit tests. |
| Old assets | archived in `public/branding/legacy/`. |
| Source of truth | `python3 scripts/generate-brand-emblem.py` regenerates the family and the production files. |
| Validators | new `validate-pwa-icon-assets.mjs` (real PNG dimensions, separate maskable, safe-zone constant, theme parity, Organization logo, weights, no second SW); `pwa-mobile-contract` updated to the four-icon contract. |

**Still not done / untested:** service worker stays unregistered (blocked on real-device tests); social preview images (1200x630 homepage card, vehicle fallback) not redrawn; no real screenshots for the manifest; no Android/iOS/desktop install test, no Lighthouse run; the install card's look on devices is unseen; trademark similarity not assessed; lockup SVG text is not outlined.

## Brand asset audit
Palette note (superseded by the decision above): the logo PNG itself measures navy `#021F3E` / teal `#027070`; the concept board lists `#06304E / #00A99D / #E10600`. The app's canonical tokens were chosen. Existing wordmark untouched.

## Emblem (Stage 2) — built and adopted
Location: `public/branding/emblem/` (now the adopted source set). Regenerate: `python3 scripts/generate-brand-emblem.py` (needs `rsvg-convert`).
Contents: master/flat SVG, single-colour navy, black, white-reversed (true transparent cut-outs), 2048 and 512 PNG, small-size optical SVG with 16/32/48 favicons, `icons/` any 192/512, maskable 192/512 (emblem at 62% of canvas for the safe zone), Apple touch 180, 96px badge, horizontal/stacked/slogan lockup SVGs.
Honest limits: hand-built geometry (original, not traced from the AI board); lockup text is live text with a font stack, **not outlined** and does not use the official wordmark artwork; no trademark/similarity search was possible here; no device or Lighthouse testing; the K reading is subtle and needs design review; small favicons are legible as a wheel but the road detail is minimal at 16px.

## Not done
Social previews/structured-data imagery beyond the logo URL, release/notification polish, and all device tests.

## Proposed order after approval
1. Approve emblem + palette. 2. Generate production icon family and wire manifest/index (separate maskable entries, 180 Apple icon, aligned theme colour, drop forced orientation). 3. Update the `pwa-mobile-contract` validator to the approved palette. 4. Social images and Organization logo. 5. Mount and fix `AppInstallPrompt` (iOS instructions, dismissal, `appinstalled`). 6. Device test plan, then decide SW registration.
